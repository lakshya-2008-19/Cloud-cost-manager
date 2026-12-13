"""Thread-safe Python 3.11 authentication store using hashlib.scrypt & constant-time checks."""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import hmac
import re
import secrets
import threading
import time
from typing import Any, Dict, Optional
import uuid

SESSION_TTL_SECONDS = 60 * 60 * 12  # 12 hours
MAX_ACCOUNTS = 500
SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_KEY_LEN = 64
DUMMY_SALT_HEX = "00112233445566778899aabbccddeeff"

_IDENTIFIER_RE = re.compile(r"^[a-z0-9._@+-]+$")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class AuthError(ValueError):
    """Domain error with an HTTP status code."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


class AuthStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._accounts_by_key: Dict[str, Dict[str, Any]] = {}
        self._accounts_by_id: Dict[str, Dict[str, Any]] = {}
        self._sessions: Dict[str, Dict[str, Any]] = {}

    @staticmethod
    def _normalize_identifier(raw: str) -> str:
        return raw.strip().lower()

    @staticmethod
    def _derive_scrypt(password: str, salt_hex: str) -> bytes:
        return hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt_hex.encode("utf-8"),
            n=SCRYPT_N,
            r=SCRYPT_R,
            p=SCRYPT_P,
            dklen=SCRYPT_KEY_LEN,
        )

    def _hash_password(self, password: str, salt_hex: str) -> str:
        return self._derive_scrypt(password, salt_hex).hex()

    def _verify_password(self, password: str, salt_hex: str, expected_hash_hex: str) -> bool:
        derived = self._derive_scrypt(password, salt_hex)
        try:
            expected = bytes.fromhex(expected_hash_hex)
        except ValueError:
            return False
        if len(derived) != len(expected):
            return False
        return hmac.compare_digest(derived, expected)

    def _issue_token_locked(self, user_id: str) -> str:
        token = secrets.token_hex(32)
        self._sessions[token] = {
            "userId": user_id,
            "expiresAt": time.time() + SESSION_TTL_SECONDS,
        }
        return token

    def register(
        self,
        identifier: str,
        password: str,
        display_name: Optional[str] = None,
        role: Optional[str] = None,
    ) -> Dict[str, Any]:
        norm_id = self._normalize_identifier(identifier or "")
        raw_pw = "" if password is None else str(password)

        if len(norm_id) < 3 or len(norm_id) > 100:
            raise AuthError(
                "Unique ID or work email must be between 3 and 100 characters.",
                400,
            )
        if not _IDENTIFIER_RE.match(norm_id):
            raise AuthError(
                "Unique ID or email may only contain letters, numbers, and . _ @ + - characters.",
                400,
            )
        if len(raw_pw) < 6 or len(raw_pw) > 128:
            raise AuthError("Password must be at least 6 characters long.", 400)

        clean_display = (display_name or "").strip()[:80]
        if not clean_display:
            clean_display = norm_id.split("@")[0] or norm_id

        clean_role = (
            "System Administrator"
            if role == "System Administrator"
            else "IT Finance Manager"
        )

        # Derive salted scrypt hash outside lock for smooth concurrency
        salt_hex = secrets.token_hex(16)
        hash_hex = self._hash_password(raw_pw, salt_hex)

        with self._lock:
            if norm_id in self._accounts_by_key:
                raise AuthError(
                    "An account with this Unique ID or email already exists. Please sign in.",
                    409,
                )
            if len(self._accounts_by_key) >= MAX_ACCOUNTS:
                raise AuthError("Account capacity reached for this session.", 400)

            user = {
                "id": str(uuid.uuid4()),
                "identifier": norm_id,
                "displayName": clean_display,
                "role": clean_role,
                "createdAt": _utc_now_iso(),
            }
            record = {
                "user": user,
                "saltHex": salt_hex,
                "hashHex": hash_hex,
            }
            self._accounts_by_key[norm_id] = record
            self._accounts_by_id[user["id"]] = record
            token = self._issue_token_locked(user["id"])

        return {"user": user, "token": token}

    def login(self, identifier: str, password: str) -> Dict[str, Any]:
        norm_id = self._normalize_identifier(identifier or "")
        raw_pw = "" if password is None else str(password)

        if not norm_id or not raw_pw:
            raise AuthError(
                "Please enter both your Unique ID / email and password.",
                401,
            )

        with self._lock:
            record = self._accounts_by_key.get(norm_id)

        if record is None:
            # Equalize response timing to prevent account enumeration
            self._derive_scrypt(raw_pw, DUMMY_SALT_HEX)
            raise AuthError(
                "Invalid Unique ID / email or password. Need an account? Switch to Register.",
                401,
            )

        if not self._verify_password(raw_pw, record["saltHex"], record["hashHex"]):
            raise AuthError(
                "Invalid Unique ID / email or password. Need an account? Switch to Register.",
                401,
            )

        with self._lock:
            token = self._issue_token_locked(record["user"]["id"])

        return {"user": record["user"], "token": token}

    def verify_token(self, token: Optional[str]) -> Optional[Dict[str, Any]]:
        if not token:
            return None
        with self._lock:
            session = self._sessions.get(token)
            if not session:
                return None
            if time.time() > session["expiresAt"]:
                self._sessions.pop(token, None)
                return None
            record = self._accounts_by_id.get(session["userId"])
            return record["user"] if record else None

    def logout(self, token: Optional[str]) -> None:
        if not token:
            return
        with self._lock:
            self._sessions.pop(token, None)
