"""Enterprise Cloud Cost Optimizer — Pure Python 3.11 HTTP API & Standalone Server.

Can run:
  1. As the dedicated backend API behind server.ts (API_ONLY=1 PORT=8001)
  2. Completely standalone serving both /api/* and built static assets from dist/ (PORT=3000)
"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import mimetypes
import os
from pathlib import Path
import platform
import re
import signal
import sys
from typing import Any, Dict, Optional, Tuple
from urllib.parse import parse_qs, unquote, urlparse

# Support direct execution via `python3 python/app.py` as well as `python3 -m python.app`
PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from python.audit_engine import (  # noqa: E402
    DEFAULT_THRESHOLD_MINUTES,
    build_remediation_runbook,
    evaluate_audit_dataset,
    generate_invoices_csv,
    process_audit_csvs,
    run_what_if_simulation,
)
from python.auth_store import AuthError, AuthStore  # noqa: E402
from python.sample_data import CSV_TEMPLATES, get_sample_scenario_data  # noqa: E402

MAX_BODY_BYTES = 2 * 1024 * 1024  # 2 MiB
_BEARER_RE = re.compile(r"^Bearer\s+([A-Za-z0-9_-]{32,256})$")
_ALLOWED_SCENARIOS = {"default", "black-friday", "post-optimization"}


def _parse_threshold_param(raw: Any) -> int:
    try:
        num = float(raw)
        if not math.isfinite(num) or num < 0 or num > 100000:
            return DEFAULT_THRESHOLD_MINUTES
        return int(math.floor(num + 0.5))
    except (TypeError, ValueError):
        return DEFAULT_THRESHOLD_MINUTES


def _parse_non_empty_str(raw: Any) -> Optional[str]:
    if not isinstance(raw, str):
        return None
    return raw if raw.strip() else None


def _parse_scenario_param(raw: Any) -> str:
    if isinstance(raw, str) and raw in _ALLOWED_SCENARIOS:
        return raw
    return "default"


def _extract_bearer_token(header: Optional[str]) -> Optional[str]:
    if not isinstance(header, str):
        return None
    match = _BEARER_RE.match(header.strip())
    return match.group(1) if match else None


def _safe_dist_path(dist_dir: Path, url_path: str) -> Optional[Path]:
    """Resolve a static file inside dist_dir with strict symlink/traversal confinement."""
    decoded = unquote(url_path).lstrip("/")
    if not decoded:
        decoded = "index.html"
    dist_real = os.path.realpath(str(dist_dir))
    candidate = os.path.realpath(os.path.join(dist_real, decoded))
    if candidate != dist_real and not candidate.startswith(dist_real + os.sep):
        return None
    p = Path(candidate)
    if p.is_file():
        return p
    return None


class FinOpsHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(
        self,
        server_address: Tuple[str, int],
        auth_store: AuthStore,
        api_only: bool = False,
        dist_dir: Optional[Path] = None,
    ) -> None:
        self.auth_store = auth_store
        self.api_only = api_only
        self.dist_dir = dist_dir or (PROJECT_ROOT / "dist")
        super().__init__(server_address, FinOpsRequestHandler)


class FinOpsRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server: FinOpsHTTPServer  # type: ignore[assignment]

    def version_string(self) -> str:
        return "FinOps-Python"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        if os.environ.get("FINOPS_QUIET_LOGS") == "1":
            return
        sys.stderr.write(f"[python-api] {self.address_string()} - {format % args}\n")

    def _send_bytes(
        self,
        status: int,
        body: bytes,
        content_type: str,
        extra_headers: Optional[Dict[str, str]] = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra_headers:
            for key, val in extra_headers.items():
                self.send_header(key, val)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _send_json(
        self,
        status: int,
        payload: Dict[str, Any],
        no_store: bool = False,
    ) -> None:
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        headers = {"Cache-Control": "no-store"} if no_store else None
        self._send_bytes(status, raw, "application/json; charset=utf-8", headers)

    def _read_json_body(self) -> Tuple[Optional[Dict[str, Any]], Optional[Tuple[int, str]]]:
        raw_len = self.headers.get("Content-Length")
        if raw_len is None:
            return None, (400, "Missing Content-Length header.")
        try:
            content_length = int(raw_len)
        except ValueError:
            return None, (400, "Invalid Content-Length header.")

        if content_length < 0:
            return None, (400, "Invalid Content-Length header.")
        if content_length > MAX_BODY_BYTES:
            return None, (413, "Request payload exceeds the 2 MB limit.")

        raw_body = self.rfile.read(content_length) if content_length > 0 else b"{}"
        try:
            parsed = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, (400, "Invalid JSON request payload.")

        if not isinstance(parsed, dict):
            return None, (400, "Invalid JSON request payload.")
        return parsed, None

    def do_HEAD(self) -> None:  # noqa: N802
        self.do_GET()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        if path == "/api/health":
            self._send_json(
                200,
                {
                    "ok": True,
                    "runtime": "python",
                    "pythonVersion": platform.python_version(),
                },
            )
            return

        if path == "/api/auth/me":
            token = _extract_bearer_token(self.headers.get("Authorization"))
            user = self.server.auth_store.verify_token(token)
            if not user:
                self._send_json(401, {"error": "Unauthenticated session."}, no_store=True)
                return
            self._send_json(200, {"user": user}, no_store=True)
            return

        if path == "/api/audit/sample":
            try:
                scenario_id = _parse_scenario_param((query.get("scenario") or ["default"])[0])
                threshold_minutes = _parse_threshold_param(
                    (query.get("threshold") or [DEFAULT_THRESHOLD_MINUTES])[0]
                )
                raw_dept = (query.get("department") or ["ALL"])[0]
                dept_filter = raw_dept.strip() if isinstance(raw_dept, str) and raw_dept.strip() else "ALL"

                scenario_data = get_sample_scenario_data(scenario_id)
                dataset = process_audit_csvs(
                    usage_csv=scenario_data["usageCsv"],
                    rate_card_csv=scenario_data["rateCardCsv"],
                    budgets_csv=scenario_data["budgetsCsv"],
                    dataset_label=scenario_data["datasetLabel"],
                    scenario_id=scenario_id,
                )
                evaluation = evaluate_audit_dataset(
                    dataset,
                    threshold_minutes=threshold_minutes,
                    department_filter=dept_filter,
                )
                self._send_json(200, {"dataset": dataset, "evaluation": evaluation})
            except Exception as exc:  # noqa: BLE001
                self._send_json(500, {"error": str(exc) or "Failed to load sample audit data."})
            return

        if path.startswith("/api/audit/templates/"):
            template_type = path[len("/api/audit/templates/") :]
            if template_type not in CSV_TEMPLATES:
                self._send_json(404, {"error": "Unknown template type."})
                return
            csv_bytes = (CSV_TEMPLATES[template_type] + "\r\n").encode("utf-8")
            self._send_bytes(
                200,
                csv_bytes,
                "text/csv; charset=utf-8",
                {"Content-Disposition": f'attachment; filename="{template_type}.csv"'},
            )
            return

        if path.startswith("/api/"):
            self._send_json(404, {"error": "API endpoint not found."})
            return

        if self.server.api_only:
            self._send_json(404, {"error": "Static assets are served by the frontend host."})
            return

        # Standalone static asset serving from dist/
        target = _safe_dist_path(self.server.dist_dir, path)
        if target is None:
            index_file = _safe_dist_path(self.server.dist_dir, "index.html")
            if index_file is None:
                self._send_bytes(
                    404,
                    b"Build artifacts not found. Run `npm run build` first.",
                    "text/plain; charset=utf-8",
                )
                return
            target = index_file

        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type in (
            "application/javascript",
            "application/json",
            "image/svg+xml",
        ):
            content_type = f"{content_type}; charset=utf-8"

        try:
            data = target.read_bytes()
        except OSError:
            self._send_bytes(500, b"Failed to read static file.", "text/plain; charset=utf-8")
            return
        self._send_bytes(200, data, content_type)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/auth/logout":
            token = _extract_bearer_token(self.headers.get("Authorization"))
            self.server.auth_store.logout(token)
            self._send_json(200, {"ok": True}, no_store=True)
            return

        body, err = self._read_json_body()
        if err is not None:
            self._send_json(err[0], {"error": err[1]}, no_store=path.startswith("/api/auth/"))
            return
        assert body is not None

        if path == "/api/auth/register":
            try:
                identifier = body.get("identifier") if isinstance(body.get("identifier"), str) else ""
                password = body.get("password") if isinstance(body.get("password"), str) else ""
                display_name = (
                    body.get("displayName") if isinstance(body.get("displayName"), str) else None
                )
                role = (
                    body.get("role")
                    if body.get("role") in ("System Administrator", "IT Finance Manager")
                    else None
                )
                result = self.server.auth_store.register(
                    identifier=identifier,
                    password=password,
                    display_name=display_name,
                    role=role,
                )
                self._send_json(201, result, no_store=True)
            except AuthError as exc:
                self._send_json(exc.status_code, {"error": str(exc)}, no_store=True)
            except Exception:  # noqa: BLE001
                self._send_json(400, {"error": "Unable to register account."}, no_store=True)
            return

        if path == "/api/auth/login":
            try:
                identifier = body.get("identifier") if isinstance(body.get("identifier"), str) else ""
                password = body.get("password") if isinstance(body.get("password"), str) else ""
                result = self.server.auth_store.login(identifier=identifier, password=password)
                self._send_json(200, result, no_store=True)
            except AuthError as exc:
                self._send_json(exc.status_code, {"error": str(exc)}, no_store=True)
            except Exception:  # noqa: BLE001
                self._send_json(401, {"error": "Invalid credentials."}, no_store=True)
            return

        if path == "/api/audit/process":
            try:
                usage_csv = _parse_non_empty_str(body.get("usageCsv"))
                rate_card_csv = _parse_non_empty_str(body.get("rateCardCsv"))
                budgets_csv = _parse_non_empty_str(body.get("budgetsCsv"))
                if not usage_csv or not rate_card_csv or not budgets_csv:
                    self._send_json(
                        400,
                        {
                            "error": (
                                "All three CSV datasets (usage_logs.csv, rate_card.csv, "
                                "budgets.csv) are required."
                            )
                        },
                    )
                    return

                raw_label = body.get("datasetLabel")
                dataset_label = (
                    raw_label.strip()[:120]
                    if isinstance(raw_label, str) and raw_label.strip()
                    else "Custom Uploaded CSV Audit"
                )
                threshold_minutes = _parse_threshold_param(
                    body.get("thresholdMinutes", DEFAULT_THRESHOLD_MINUTES)
                )
                raw_dept = body.get("departmentFilter")
                dept_filter = (
                    raw_dept.strip()
                    if isinstance(raw_dept, str) and raw_dept.strip()
                    else "ALL"
                )

                dataset = process_audit_csvs(
                    usage_csv=usage_csv,
                    rate_card_csv=rate_card_csv,
                    budgets_csv=budgets_csv,
                    dataset_label=dataset_label,
                )
                evaluation = evaluate_audit_dataset(
                    dataset,
                    threshold_minutes=threshold_minutes,
                    department_filter=dept_filter,
                )
                self._send_json(200, {"dataset": dataset, "evaluation": evaluation})
            except Exception as exc:  # noqa: BLE001
                self._send_json(
                    400, {"error": str(exc) or "Failed to process uploaded CSVs."}
                )
            return

        if path == "/api/audit/evaluate":
            try:
                dataset = body.get("dataset")
                if not isinstance(dataset, dict) or not isinstance(dataset.get("validSessions"), list):
                    self._send_json(400, {"error": "Valid parsed audit dataset is required."})
                    return
                threshold_minutes = _parse_threshold_param(
                    body.get("thresholdMinutes", DEFAULT_THRESHOLD_MINUTES)
                )
                raw_dept = body.get("departmentFilter")
                dept_filter = (
                    raw_dept.strip()
                    if isinstance(raw_dept, str) and raw_dept.strip()
                    else "ALL"
                )
                evaluation = evaluate_audit_dataset(
                    dataset,
                    threshold_minutes=threshold_minutes,
                    department_filter=dept_filter,
                )
                self._send_json(200, {"evaluation": evaluation})
            except Exception as exc:  # noqa: BLE001
                self._send_json(400, {"error": str(exc) or "Failed to evaluate audit dataset."})
            return

        if path == "/api/audit/simulate":
            try:
                dataset = body.get("dataset")
                params = body.get("params")
                if not isinstance(dataset, dict) or not isinstance(params, dict):
                    self._send_json(400, {"error": "Dataset and simulation params are required."})
                    return
                simulation = run_what_if_simulation(dataset, params)
                self._send_json(200, {"simulation": simulation})
            except Exception as exc:  # noqa: BLE001
                self._send_json(400, {"error": str(exc) or "Failed to run What-If simulation."})
            return

        if path == "/api/audit/remediation":
            try:
                targets = body.get("targetAnomalies")
                if not isinstance(targets, list):
                    self._send_json(400, {"error": "targetAnomalies array is required."})
                    return
                threshold_minutes = _parse_threshold_param(
                    body.get("thresholdMinutes", DEFAULT_THRESHOLD_MINUTES)
                )
                runbook = build_remediation_runbook(targets, threshold_minutes)
                self._send_json(200, runbook)
            except Exception as exc:  # noqa: BLE001
                self._send_json(400, {"error": str(exc) or "Failed to build remediation runbook."})
            return

        if path == "/api/audit/invoice-preview":
            try:
                evaluation = body.get("evaluation")
                if not isinstance(evaluation, dict) or not isinstance(evaluation.get("sessions"), list):
                    self._send_json(400, {"error": "Valid audit evaluation object is required."})
                    return
                csv_text = generate_invoices_csv(evaluation)
                self._send_json(200, {"csv": csv_text})
            except Exception as exc:  # noqa: BLE001
                self._send_json(400, {"error": str(exc) or "Failed to preview invoice CSV."})
            return

        if path == "/api/audit/export":
            try:
                usage_csv = _parse_non_empty_str(body.get("usageCsv"))
                rate_card_csv = _parse_non_empty_str(body.get("rateCardCsv"))
                budgets_csv = _parse_non_empty_str(body.get("budgetsCsv"))
                if not usage_csv or not rate_card_csv or not budgets_csv:
                    self._send_json(
                        400, {"error": "Cannot export invoice: audit CSV data is missing."}
                    )
                    return

                threshold_minutes = _parse_threshold_param(
                    body.get("thresholdMinutes", DEFAULT_THRESHOLD_MINUTES)
                )
                raw_dept = body.get("departmentFilter")
                dept_filter = (
                    raw_dept.strip()
                    if isinstance(raw_dept, str) and raw_dept.strip()
                    else "ALL"
                )

                dataset = process_audit_csvs(
                    usage_csv=usage_csv,
                    rate_card_csv=rate_card_csv,
                    budgets_csv=budgets_csv,
                )
                evaluation = evaluate_audit_dataset(
                    dataset,
                    threshold_minutes=threshold_minutes,
                    department_filter=dept_filter,
                )
                csv_output = generate_invoices_csv(evaluation)
                self._send_bytes(
                    200,
                    csv_output.encode("utf-8"),
                    "text/csv; charset=utf-8",
                    {"Content-Disposition": 'attachment; filename="client_invoices.csv"'},
                )
            except Exception as exc:  # noqa: BLE001
                self._send_json(
                    400, {"error": str(exc) or "Failed to generate invoice CSV."}
                )
            return

        self._send_json(404, {"error": "API endpoint not found."})


def create_server(
    host: str = "127.0.0.1",
    port: int = 8001,
    api_only: bool = False,
) -> FinOpsHTTPServer:
    return FinOpsHTTPServer((host, port), AuthStore(), api_only=api_only)


def main() -> None:
    port = int(os.environ.get("PORT", "3000"))
    api_only = os.environ.get("API_ONLY", "0") == "1"
    host = "127.0.0.1" if api_only else "0.0.0.0"

    server = create_server(host=host, port=port, api_only=api_only)

    def _shutdown_handler(_signum: int, _frame: Any) -> None:
        raise KeyboardInterrupt()

    signal.signal(signal.SIGTERM, _shutdown_handler)
    signal.signal(signal.SIGINT, _shutdown_handler)

    mode = "API-only" if api_only else "Standalone"
    print(
        f"Enterprise Cloud Cost Optimizer (Python {platform.python_version()} · {mode}) "
        f"listening on http://{host}:{port}",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
