"""Pure Python 3.11 FinOps Cloud Cost Audit Engine.

Handles RFC-4180 CSV ingestion, fault-tolerant validation, departmental
chargebacks, vampire server anomaly detection, What-If optimization
simulation, remediation runbook generation, and sanitized invoice export.
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
import math
import re
from typing import Any, Dict, List, Optional, Tuple, Union

DEFAULT_THRESHOLD_MINUTES = 1440
MAX_CSV_ROWS = 25000

_STRICT_NUMBER_RE = re.compile(r"^-?\d+(\.\d+)?$")
_WHITESPACE_RE = re.compile(r"\s+")
_NUMERIC_STRIP_RE = re.compile(r"[$,\s]")
_PLAIN_NEG_NUM_RE = re.compile(r"^-\d+(\.\d+)?$")
_FORMULA_PREFIX_RE = re.compile(r"^[=+\-@\t\r]")
_CSV_QUOTE_CHARS_RE = re.compile(r'[",\r\n]')


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def round_currency(amount: float) -> float:
    if not math.isfinite(amount):
        return 0.0
    if amount >= 0:
        return math.floor((amount + 1e-12) * 100.0 + 0.5) / 100.0
    return -math.floor((-amount + 1e-12) * 100.0 + 0.5) / 100.0


def _round_tenths(value: float) -> float:
    if not math.isfinite(value):
        return 0.0
    if value >= 0:
        return math.floor((value + 1e-12) * 10.0 + 0.5) / 10.0
    return -math.floor((-value + 1e-12) * 10.0 + 0.5) / 10.0


def parse_csv(text: str) -> Dict[str, Any]:
    """RFC-4180 compliant CSV parser supporting quoted commas, escaped quotes,
    BOM stripping, and mixed CRLF/LF line endings with 1-indexed row numbers."""
    cleaned = text.lstrip("\ufeff")
    records: List[Dict[str, Any]] = []

    current_field: List[str] = []
    current_row: List[str] = []
    in_quotes = False
    line_number = 1
    record_start_line = 1

    length = len(cleaned)
    i = 0
    while i < length:
        ch = cleaned[i]
        nxt = cleaned[i + 1] if i + 1 < length else ""

        if in_quotes:
            if ch == '"' and nxt == '"':
                current_field.append('"')
                i += 2
                continue
            if ch == '"':
                in_quotes = False
            else:
                if ch == "\n":
                    line_number += 1
                current_field.append(ch)
            i += 1
            continue

        if ch == '"':
            in_quotes = True
        elif ch == ",":
            current_row.append("".join(current_field).strip())
            current_field = []
        elif ch in ("\r", "\n"):
            if ch == "\r" and nxt == "\n":
                i += 1
            current_row.append("".join(current_field).strip())
            if any(len(cell) > 0 for cell in current_row):
                records.append({"rowNumber": record_start_line, "values": current_row})
            current_row = []
            current_field = []
            line_number += 1
            record_start_line = line_number
        else:
            current_field.append(ch)

        i += 1

    if current_field or current_row:
        current_row.append("".join(current_field).strip())
        if any(len(cell) > 0 for cell in current_row):
            records.append({"rowNumber": record_start_line, "values": current_row})

    if not records:
        return {"headers": [], "rows": []}

    headers = [
        _WHITESPACE_RE.sub("_", h.lower())
        for h in records[0]["values"]
    ]
    rows = records[1 : MAX_CSV_ROWS + 1]
    return {"headers": headers, "rows": rows}


def _find_column_index(headers: List[str], candidates: List[str]) -> int:
    for candidate in candidates:
        if candidate in headers:
            return headers.index(candidate)
    return -1


def _parse_strict_number(raw: str) -> Optional[Union[int, float]]:
    normalized = _NUMERIC_STRIP_RE.sub("", raw)
    if not normalized or not _STRICT_NUMBER_RE.match(normalized):
        return None
    if "." not in normalized:
        try:
            return int(normalized)
        except ValueError:
            return None
    try:
        parsed = float(normalized)
    except ValueError:
        return None
    if not math.isfinite(parsed):
        return None
    return parsed


def _cell(values: List[str], idx: int) -> str:
    if idx < 0 or idx >= len(values):
        return ""
    return values[idx].strip()


def process_audit_csvs(
    usage_csv: str,
    rate_card_csv: str,
    budgets_csv: str,
    dataset_label: Optional[str] = None,
    scenario_id: Optional[str] = None,
) -> Dict[str, Any]:
    skipped_rows: List[Dict[str, Any]] = []

    # 1. Parse rate_card.csv
    rate_table = parse_csv(rate_card_csv)
    server_type_col = _find_column_index(
        rate_table["headers"],
        ["server_type", "instance_type", "tier", "server_tier"],
    )
    rate_col = _find_column_index(
        rate_table["headers"],
        ["rate_per_min", "cost_per_min", "rate", "price_per_min"],
    )
    if server_type_col == -1 or rate_col == -1:
        raise ValueError(
            'rate_card.csv must include "server_type" and "rate_per_min" columns.'
        )

    rate_map: Dict[str, Dict[str, Any]] = {}
    for row in rate_table["rows"]:
        values = row["values"]
        row_num = row["rowNumber"]
        server_type = _cell(values, server_type_col)
        raw_rate = _cell(values, rate_col)
        parsed_rate = _parse_strict_number(raw_rate)

        if not server_type:
            skipped_rows.append(
                {
                    "source": "rate_card.csv",
                    "rowNumber": row_num,
                    "sessionId": "—",
                    "clientId": "—",
                    "serverType": "(empty)",
                    "rawMinutes": raw_rate,
                    "reasonCode": "MISSING_REQUIRED_FIELD",
                    "reasonMessage": "Missing server_type in rate card.",
                }
            )
            continue

        if parsed_rate is None or parsed_rate < 0:
            skipped_rows.append(
                {
                    "source": "rate_card.csv",
                    "rowNumber": row_num,
                    "sessionId": "—",
                    "clientId": "—",
                    "serverType": server_type,
                    "rawMinutes": raw_rate,
                    "reasonCode": "INVALID_MINUTES",
                    "reasonMessage": f'Invalid rate_per_min value ("{raw_rate}") for {server_type}.',
                }
            )
            continue

        rate_map[server_type] = {
            "serverType": server_type,
            "ratePerMin": float(parsed_rate),
            "hourlyRate": round_currency(float(parsed_rate) * 60.0),
        }

    # 2. Parse budgets.csv
    budget_table = parse_csv(budgets_csv)
    budget_client_col = _find_column_index(
        budget_table["headers"],
        ["client_id", "department", "dept_id", "department_id"],
    )
    budget_amount_col = _find_column_index(
        budget_table["headers"],
        ["monthly_budget", "budget", "budget_usd", "monthly_limit"],
    )
    if budget_client_col == -1 or budget_amount_col == -1:
        raise ValueError(
            'budgets.csv must include "client_id" and "monthly_budget" columns.'
        )

    budget_map: Dict[str, Dict[str, Any]] = {}
    for row in budget_table["rows"]:
        values = row["values"]
        row_num = row["rowNumber"]
        client_id = _cell(values, budget_client_col)
        raw_budget = _cell(values, budget_amount_col)
        parsed_budget = _parse_strict_number(raw_budget)

        if not client_id:
            skipped_rows.append(
                {
                    "source": "budgets.csv",
                    "rowNumber": row_num,
                    "sessionId": "—",
                    "clientId": "(empty)",
                    "serverType": "—",
                    "rawMinutes": raw_budget,
                    "reasonCode": "MISSING_REQUIRED_FIELD",
                    "reasonMessage": "Missing client_id in budgets table.",
                }
            )
            continue

        if parsed_budget is None or parsed_budget < 0:
            skipped_rows.append(
                {
                    "source": "budgets.csv",
                    "rowNumber": row_num,
                    "sessionId": "—",
                    "clientId": client_id,
                    "serverType": "—",
                    "rawMinutes": raw_budget,
                    "reasonCode": "INVALID_MINUTES",
                    "reasonMessage": f'Invalid monthly_budget value ("{raw_budget}") for {client_id}.',
                }
            )
            continue

        budget_map[client_id] = {
            "clientId": client_id,
            "monthlyBudget": round_currency(float(parsed_budget)),
        }

    # 3. Parse usage_logs.csv with fault-tolerant validation
    usage_table = parse_csv(usage_csv)
    session_col = _find_column_index(usage_table["headers"], ["session_id", "id", "run_id"])
    usage_client_col = _find_column_index(
        usage_table["headers"],
        ["client_id", "department", "dept_id", "department_id"],
    )
    usage_server_col = _find_column_index(
        usage_table["headers"],
        ["server_type", "instance_type", "tier", "server_tier"],
    )
    minutes_col = _find_column_index(
        usage_table["headers"],
        ["minutes_used", "runtime_minutes", "minutes", "duration_minutes"],
    )
    region_col = _find_column_index(usage_table["headers"], ["region", "aws_region", "zone"])
    env_col = _find_column_index(usage_table["headers"], ["environment", "env", "stage"])
    owner_col = _find_column_index(usage_table["headers"], ["owner", "owner_email", "maintainer"])

    if (
        session_col == -1
        or usage_client_col == -1
        or usage_server_col == -1
        or minutes_col == -1
    ):
        raise ValueError(
            'usage_logs.csv must include "session_id", "client_id", "server_type", and "minutes_used" columns.'
        )

    seen_session_ids: set[str] = set()
    valid_sessions: List[Dict[str, Any]] = []

    for row in usage_table["rows"]:
        values = row["values"]
        row_num = row["rowNumber"]
        session_id = _cell(values, session_col)
        client_id = _cell(values, usage_client_col)
        server_type = _cell(values, usage_server_col)
        raw_minutes = _cell(values, minutes_col)

        if not session_id or not client_id or not server_type or not raw_minutes:
            skipped_rows.append(
                {
                    "source": "usage_logs.csv",
                    "rowNumber": row_num,
                    "sessionId": session_id or "(empty)",
                    "clientId": client_id or "(empty)",
                    "serverType": server_type or "(empty)",
                    "rawMinutes": raw_minutes or "(empty)",
                    "reasonCode": "MISSING_REQUIRED_FIELD",
                    "reasonMessage": "Row is missing one or more required fields.",
                }
            )
            continue

        if session_id in seen_session_ids:
            skipped_rows.append(
                {
                    "source": "usage_logs.csv",
                    "rowNumber": row_num,
                    "sessionId": session_id,
                    "clientId": client_id,
                    "serverType": server_type,
                    "rawMinutes": raw_minutes,
                    "reasonCode": "DUPLICATE_SESSION_ID",
                    "reasonMessage": (
                        f'Duplicate session_id "{session_id}" already processed; '
                        "skipped to prevent double billing."
                    ),
                }
            )
            continue

        parsed_minutes = _parse_strict_number(raw_minutes)
        if parsed_minutes is None:
            skipped_rows.append(
                {
                    "source": "usage_logs.csv",
                    "rowNumber": row_num,
                    "sessionId": session_id,
                    "clientId": client_id,
                    "serverType": server_type,
                    "rawMinutes": raw_minutes,
                    "reasonCode": "INVALID_MINUTES",
                    "reasonMessage": (
                        f'Non-numeric minutes_used value ("{raw_minutes}"); '
                        "expected a positive number."
                    ),
                }
            )
            continue

        if parsed_minutes <= 0:
            skipped_rows.append(
                {
                    "source": "usage_logs.csv",
                    "rowNumber": row_num,
                    "sessionId": session_id,
                    "clientId": client_id,
                    "serverType": server_type,
                    "rawMinutes": raw_minutes,
                    "reasonCode": "NEGATIVE_OR_ZERO_MINUTES",
                    "reasonMessage": (
                        f"Invalid runtime ({parsed_minutes} min); "
                        "minutes_used must be greater than zero."
                    ),
                }
            )
            continue

        rate_entry = rate_map.get(server_type)
        if rate_entry is None:
            skipped_rows.append(
                {
                    "source": "usage_logs.csv",
                    "rowNumber": row_num,
                    "sessionId": session_id,
                    "clientId": client_id,
                    "serverType": server_type,
                    "rawMinutes": raw_minutes,
                    "reasonCode": "UNKNOWN_SERVER_TYPE",
                    "reasonMessage": f'Unknown server_type "{server_type}" not defined in rate_card.csv.',
                }
            )
            continue

        region = _cell(values, region_col) or "us-east-1"
        environment = _cell(values, env_col) or "Production"
        owner = _cell(values, owner_col) or "cloud-ops@enterprise.io"

        seen_session_ids.add(session_id)
        valid_sessions.append(
            {
                "rowNumber": row_num,
                "sessionId": session_id,
                "clientId": client_id,
                "serverType": server_type,
                "minutesUsed": parsed_minutes,
                "ratePerMin": rate_entry["ratePerMin"],
                "sessionCost": round_currency(float(parsed_minutes) * rate_entry["ratePerMin"]),
                "region": region,
                "environment": environment,
                "owner": owner,
            }
        )

    return {
        "datasetLabel": dataset_label if dataset_label else "Custom Uploaded Audit",
        "scenarioId": scenario_id if scenario_id else "custom",
        "loadedAt": _utc_now_iso(),
        "rawCsvs": {
            "usageCsv": usage_csv,
            "rateCardCsv": rate_card_csv,
            "budgetsCsv": budgets_csv,
        },
        "rateCard": list(rate_map.values()),
        "budgets": list(budget_map.values()),
        "validSessions": valid_sessions,
        "skippedRows": skipped_rows,
        "totalInputUsageRows": len(usage_table["rows"]),
    }


def _build_shutdown_recommendation(
    minutes_used: float,
    threshold_minutes: int,
    server_type: str,
    environment: str,
) -> Tuple[str, str]:
    if minutes_used <= threshold_minutes:
        return ("NORMAL", "Within approved runtime policy.")

    ratio = (minutes_used / threshold_minutes) if threshold_minutes > 0 else 2.0
    env_lower = environment.lower()
    is_non_prod = ("staging" in env_lower) or ("dev" in env_lower) or ("sandbox" in env_lower)

    if ratio >= 1.8 or server_type.startswith("m5.") or server_type.startswith("c6i."):
        if is_non_prod:
            msg = (
                f"Terminate idle {environment} {server_type} immediately and "
                f"enforce an off-hours {threshold_minutes}m auto-stop scheduler."
            )
        else:
            msg = (
                f"Terminate or downsize idle {server_type} immediately and "
                f"enforce a {threshold_minutes}m auto-stop scheduler."
            )
        return ("CRITICAL", msg)

    return (
        "WARNING",
        (
            f"Verify active workload on {server_type} ({environment}); "
            f"enable idle CPU shutdown policy after {threshold_minutes}m."
        ),
    )


def evaluate_audit_dataset(
    dataset: Dict[str, Any],
    threshold_minutes: Union[int, float] = DEFAULT_THRESHOLD_MINUTES,
    department_filter: str = "ALL",
) -> Dict[str, Any]:
    try:
        t_val = float(threshold_minutes)
        safe_threshold = int(math.floor(t_val + 0.5)) if math.isfinite(t_val) and t_val >= 0 else DEFAULT_THRESHOLD_MINUTES
    except (TypeError, ValueError):
        safe_threshold = DEFAULT_THRESHOLD_MINUTES

    budget_lookup: Dict[str, float] = {}
    departments_list: List[str] = []
    dept_seen: set[str] = set()

    for b in dataset.get("budgets", []):
        cid = b["clientId"]
        budget_lookup[cid] = float(b["monthlyBudget"])
        if cid not in dept_seen:
            dept_seen.add(cid)
            departments_list.append(cid)

    for s in dataset.get("validSessions", []):
        cid = s["clientId"]
        if cid not in dept_seen:
            dept_seen.add(cid)
            departments_list.append(cid)

    active_filter = (
        department_filter
        if department_filter and department_filter != "ALL" and department_filter in dept_seen
        else "ALL"
    )

    all_evaluated: List[Dict[str, Any]] = []
    for s in dataset.get("validSessions", []):
        minutes_used = s["minutesUsed"]
        is_anomaly = minutes_used > safe_threshold
        excess_minutes = (minutes_used - safe_threshold) if is_anomaly else 0
        estimated_waste = (
            round_currency(float(excess_minutes) * float(s["ratePerMin"]))
            if is_anomaly
            else 0.0
        )
        severity, recommendation = _build_shutdown_recommendation(
            float(minutes_used),
            safe_threshold,
            s["serverType"],
            s["environment"],
        )
        evaluated = dict(s)
        evaluated.update(
            {
                "isAnomaly": is_anomaly,
                "statusFlag": "ANOMALY" if is_anomaly else "NORMAL",
                "excessMinutes": excess_minutes,
                "estimatedWaste": estimated_waste,
                "severity": severity,
                "recommendation": recommendation,
            }
        )
        all_evaluated.append(evaluated)

    filtered_sessions = (
        all_evaluated
        if active_filter == "ALL"
        else [s for s in all_evaluated if s["clientId"] == active_filter]
    )
    target_departments = departments_list if active_filter == "ALL" else [active_filter]

    chargebacks: List[Dict[str, Any]] = []
    for client_id in target_departments:
        dept_sessions = [s for s in all_evaluated if s["clientId"] == client_id]
        actual_spend = round_currency(sum(float(s["sessionCost"]) for s in dept_sessions))
        anomaly_sessions = [s for s in dept_sessions if s["isAnomaly"]]
        flagged_waste = round_currency(sum(float(s["estimatedWaste"]) for s in anomaly_sessions))
        has_budget = client_id in budget_lookup
        monthly_budget = budget_lookup.get(client_id, 0.0)
        variance = round_currency(monthly_budget - actual_spend)

        if monthly_budget > 0:
            utilization_pct = _round_tenths((actual_spend / monthly_budget) * 100.0)
        elif actual_spend > 0:
            utilization_pct = 100.0
        else:
            utilization_pct = 0.0

        if not has_budget:
            status = "NO_BUDGET"
        elif actual_spend > monthly_budget:
            status = "OVER_BUDGET"
        else:
            status = "WITHIN_BUDGET"

        chargebacks.append(
            {
                "clientId": client_id,
                "monthlyBudget": monthly_budget,
                "actualSpend": actual_spend,
                "variance": variance,
                "utilizationPct": utilization_pct,
                "status": status,
                "sessionCount": len(dept_sessions),
                "anomalyCount": len(anomaly_sessions),
                "flaggedWaste": flagged_waste,
            }
        )

    anomalies = sorted(
        [s for s in filtered_sessions if s["isAnomaly"]],
        key=lambda item: (-float(item["estimatedWaste"]), -float(item["minutesUsed"])),
    )

    total_valid_spend = round_currency(sum(float(s["sessionCost"]) for s in filtered_sessions))
    total_flagged_waste = round_currency(sum(float(s["estimatedWaste"]) for s in anomalies))
    waste_share_pct = (
        _round_tenths((total_flagged_waste / total_valid_spend) * 100.0)
        if total_valid_spend > 0
        else 0.0
    )
    longest_runtime_minutes = max(
        (s["minutesUsed"] for s in filtered_sessions),
        default=0,
    )
    budget_overrun_count = sum(1 for c in chargebacks if c["status"] == "OVER_BUDGET")

    return {
        "thresholdMinutes": safe_threshold,
        "departmentFilter": active_filter,
        "departmentsList": departments_list,
        "kpis": {
            "totalValidSpend": total_valid_spend,
            "totalFlaggedWaste": total_flagged_waste,
            "wasteSharePct": waste_share_pct,
            "activeVampireCount": len(anomalies),
            "longestRuntimeMinutes": longest_runtime_minutes,
            "budgetOverrunCount": budget_overrun_count,
            "totalDepartments": len(chargebacks),
            "validSessionCount": len(filtered_sessions),
            "skippedRowCount": len(dataset.get("skippedRows", [])),
        },
        "chargebacks": chargebacks,
        "sessions": filtered_sessions,
        "anomalies": anomalies,
    }


def run_what_if_simulation(
    dataset: Dict[str, Any],
    params: Dict[str, Any],
) -> Dict[str, Any]:
    """Deterministic What-If FinOps Optimization Simulator."""
    sorted_tiers = sorted(
        dataset.get("rateCard", []),
        key=lambda item: float(item["ratePerMin"]),
    )
    downsize_rate_map: Dict[str, float] = {}
    tier_count = len(sorted_tiers)
    for idx, tier in enumerate(sorted_tiers):
        if idx >= max(1, tier_count - 2) and idx > 0:
            downsize_rate_map[tier["serverType"]] = float(sorted_tiers[idx - 1]["ratePerMin"])
        else:
            downsize_rate_map[tier["serverType"]] = float(tier["ratePerMin"])

    raw_discount = params.get("savingsPlanDiscountPct", 0)
    try:
        d_val = float(raw_discount)
        clamped_discount = min(50.0, max(0.0, d_val if math.isfinite(d_val) else 0.0))
    except (TypeError, ValueError):
        clamped_discount = 0.0

    raw_cap = params.get("autoStopMinutes", DEFAULT_THRESHOLD_MINUTES)
    try:
        c_val = float(raw_cap)
        clamped_cap = max(
            60,
            int(math.floor(c_val + 0.5)) if math.isfinite(c_val) else DEFAULT_THRESHOLD_MINUTES,
        )
    except (TypeError, ValueError):
        clamped_cap = DEFAULT_THRESHOLD_MINUTES

    enforce_auto_stop = bool(params.get("enforceAutoStopCap", False))
    right_size_heavy = bool(params.get("rightSizeHeavyTiers", False))

    budget_lookup: Dict[str, float] = {}
    dept_order: List[str] = []
    for b in dataset.get("budgets", []):
        cid = b["clientId"]
        budget_lookup[cid] = float(b["monthlyBudget"])
        if cid not in dept_order:
            dept_order.append(cid)
    for s in dataset.get("validSessions", []):
        cid = s["clientId"]
        if cid not in dept_order:
            dept_order.append(cid)

    auto_stop_savings = 0.0
    right_sizing_savings = 0.0
    savings_plan_savings = 0.0

    dept_baseline: Dict[str, float] = {}
    dept_projected: Dict[str, float] = {}

    for s in dataset.get("validSessions", []):
        cid = s["clientId"]
        base_cost = float(s["sessionCost"])
        dept_baseline[cid] = dept_baseline.get(cid, 0.0) + base_cost

        minutes_used = float(s["minutesUsed"])
        rate_per_min = float(s["ratePerMin"])

        capped_minutes = min(minutes_used, float(clamped_cap)) if enforce_auto_stop else minutes_used
        cost_after_cap = round_currency(capped_minutes * rate_per_min)
        auto_stop_savings += max(0.0, base_cost - cost_after_cap)

        effective_rate = (
            downsize_rate_map.get(s["serverType"], rate_per_min)
            if right_size_heavy
            else rate_per_min
        )
        cost_after_right_size = round_currency(capped_minutes * effective_rate)
        right_sizing_savings += max(0.0, cost_after_cap - cost_after_right_size)

        final_cost = round_currency(cost_after_right_size * (1.0 - clamped_discount / 100.0))
        savings_plan_savings += max(0.0, cost_after_right_size - final_cost)

        dept_projected[cid] = dept_projected.get(cid, 0.0) + final_cost

    department_rows: List[Dict[str, Any]] = []
    for client_id in dept_order:
        has_budget = client_id in budget_lookup
        monthly_budget = budget_lookup.get(client_id, 0.0)
        baseline_spend = round_currency(dept_baseline.get(client_id, 0.0))
        projected_spend = round_currency(dept_projected.get(client_id, 0.0))
        savings = round_currency(max(0.0, baseline_spend - projected_spend))

        if not has_budget:
            baseline_status = "NO_BUDGET"
            projected_status = "NO_BUDGET"
        else:
            baseline_status = "OVER_BUDGET" if baseline_spend > monthly_budget else "WITHIN_BUDGET"
            projected_status = "OVER_BUDGET" if projected_spend > monthly_budget else "WITHIN_BUDGET"

        department_rows.append(
            {
                "clientId": client_id,
                "monthlyBudget": monthly_budget,
                "baselineSpend": baseline_spend,
                "projectedSpend": projected_spend,
                "savings": savings,
                "baselineStatus": baseline_status,
                "projectedStatus": projected_status,
                "rescuedFromOverrun": (
                    baseline_status == "OVER_BUDGET" and projected_status == "WITHIN_BUDGET"
                ),
            }
        )

    baseline_monthly_spend = round_currency(sum(r["baselineSpend"] for r in department_rows))
    projected_monthly_spend = round_currency(sum(r["projectedSpend"] for r in department_rows))
    monthly_savings = round_currency(max(0.0, baseline_monthly_spend - projected_monthly_spend))
    annualized_savings = round_currency(monthly_savings * 12.0)
    savings_pct = (
        _round_tenths((monthly_savings / baseline_monthly_spend) * 100.0)
        if baseline_monthly_spend > 0
        else 0.0
    )

    baseline_overrun_count = sum(1 for r in department_rows if r["baselineStatus"] == "OVER_BUDGET")
    projected_overrun_count = sum(1 for r in department_rows if r["projectedStatus"] == "OVER_BUDGET")
    rescued_departments = [r["clientId"] for r in department_rows if r["rescuedFromOverrun"]]

    twelve_month_forecast: List[Dict[str, Any]] = []
    for m in range(1, 13):
        cum_base = round_currency(baseline_monthly_spend * m)
        cum_proj = round_currency(projected_monthly_spend * m)
        twelve_month_forecast.append(
            {
                "month": m,
                "label": f"M{m}",
                "cumulativeBaseline": cum_base,
                "cumulativeProjected": cum_proj,
                "cumulativeSavings": round_currency(max(0.0, cum_base - cum_proj)),
            }
        )

    return {
        "baselineMonthlySpend": baseline_monthly_spend,
        "projectedMonthlySpend": projected_monthly_spend,
        "monthlySavings": monthly_savings,
        "annualizedSavings": annualized_savings,
        "savingsPct": savings_pct,
        "autoStopSavings": round_currency(auto_stop_savings),
        "rightSizingSavings": round_currency(right_sizing_savings),
        "savingsPlanSavings": round_currency(savings_plan_savings),
        "baselineOverrunCount": baseline_overrun_count,
        "projectedOverrunCount": projected_overrun_count,
        "rescuedDepartments": rescued_departments,
        "departmentRows": department_rows,
        "twelveMonthForecast": twelve_month_forecast,
    }


def build_remediation_runbook(
    target_anomalies: List[Dict[str, Any]],
    threshold_minutes: int,
) -> Dict[str, str]:
    lines = [
        "#!/usr/bin/env bash",
        "# Enterprise Cloud Cost Optimizer — Automated Vampire Server Remediation",
        f"# Policy Threshold: {threshold_minutes} min | Targets: {len(target_anomalies)} session(s)",
        "",
    ]

    for item in target_anomalies:
        sid = str(item.get("sessionId", ""))
        cid = str(item.get("clientId", ""))
        stype = str(item.get("serverType", ""))
        env = str(item.get("environment", ""))
        region = str(item.get("region", "us-east-1"))
        waste = float(item.get("estimatedWaste", 0.0))

        lines.append(f"# {sid} ({cid} · {stype} · {env} · Est. Waste ${waste:.2f})")
        lines.append(
            f"aws ec2 stop-instances --region {region} --instance-ids i-{sid.lower()} --dry-run"
        )
        lines.append(
            f'aws events put-rule --region {region} --name "finops-autostop-{sid.lower()}" '
            f'--schedule-expression "rate({threshold_minutes} minutes)"'
        )
        lines.append("")

    plan_obj = {
        "generatedAt": _utc_now_iso(),
        "policyThresholdMinutes": threshold_minutes,
        "targetCount": len(target_anomalies),
        "totalEstimatedMonthlyRecoveryUsd": round_currency(
            sum(float(s.get("estimatedWaste", 0.0)) for s in target_anomalies)
        ),
        "actions": [
            {
                "sessionId": s.get("sessionId", ""),
                "department": s.get("clientId", ""),
                "serverType": s.get("serverType", ""),
                "region": s.get("region", ""),
                "environment": s.get("environment", ""),
                "owner": s.get("owner", ""),
                "minutesUsed": s.get("minutesUsed", 0),
                "excessMinutes": s.get("excessMinutes", 0),
                "estimatedWasteUsd": s.get("estimatedWaste", 0.0),
                "severity": s.get("severity", "WARNING"),
                "recommendation": s.get("recommendation", ""),
            }
            for s in target_anomalies
        ],
    }

    return {
        "cliScript": "\n".join(lines),
        "jsonPlan": json.dumps(plan_obj, indent=2),
    }


def escape_csv_cell(value: Union[str, int, float, None]) -> str:
    """Neutralizes CSV formula injection for spreadsheet apps (Excel, Google Sheets)
    on textual cells while keeping numeric values pure."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value):
            return ""
        return str(value)

    text = "" if value is None else str(value)
    is_plain_neg = bool(_PLAIN_NEG_NUM_RE.match(text))
    safe_str = f"'{text}" if (not is_plain_neg and bool(_FORMULA_PREFIX_RE.match(text))) else text
    if _CSV_QUOTE_CHARS_RE.search(safe_str):
        return '"' + safe_str.replace('"', '""') + '"'
    return safe_str


def generate_invoices_csv(evaluation: Dict[str, Any]) -> str:
    headers = [
        "record_type",
        "session_id",
        "client_id",
        "server_type",
        "minutes_used",
        "rate_per_min",
        "calculated_cost_usd",
        "excess_minutes",
        "estimated_waste_usd",
        "monthly_budget_usd",
        "budget_variance_usd",
        "status_flag",
    ]
    lines = [",".join(headers)]

    for session in evaluation.get("sessions", []):
        row = [
            "SESSION",
            session["sessionId"],
            session["clientId"],
            session["serverType"],
            session["minutesUsed"],
            f"{float(session['ratePerMin']):.2f}",
            f"{float(session['sessionCost']):.2f}",
            session["excessMinutes"],
            f"{float(session['estimatedWaste']):.2f}",
            "",
            "",
            session["statusFlag"],
        ]
        lines.append(",".join(escape_csv_cell(c) for c in row))

    chargebacks = evaluation.get("chargebacks", [])
    for dept in chargebacks:
        row = [
            "DEPARTMENT_TOTAL",
            "ALL_SESSIONS",
            dept["clientId"],
            f"{dept['sessionCount']} sessions",
            "",
            "",
            f"{float(dept['actualSpend']):.2f}",
            "",
            f"{float(dept['flaggedWaste']):.2f}",
            f"{float(dept['monthlyBudget']):.2f}",
            f"{float(dept['variance']):.2f}",
            dept["status"],
        ]
        lines.append(",".join(escape_csv_cell(c) for c in row))

    kpis = evaluation.get("kpis", {})
    total_budget = round_currency(sum(float(c["monthlyBudget"]) for c in chargebacks))
    total_variance = round_currency(total_budget - float(kpis.get("totalValidSpend", 0.0)))

    grand_row = [
        "GRAND_TOTAL",
        f"{kpis.get('validSessionCount', 0)} valid",
        evaluation.get("departmentFilter", "ALL"),
        f"threshold_{evaluation.get('thresholdMinutes', DEFAULT_THRESHOLD_MINUTES)}m",
        "",
        "",
        f"{float(kpis.get('totalValidSpend', 0.0)):.2f}",
        "",
        f"{float(kpis.get('totalFlaggedWaste', 0.0)):.2f}",
        f"{total_budget:.2f}",
        f"{total_variance:.2f}",
        "OVERRUN_ALERT" if kpis.get("budgetOverrunCount", 0) > 0 else "HEALTHY",
    ]
    lines.append(",".join(escape_csv_cell(c) for c in grand_row))

    return "\r\n".join(lines) + "\r\n"
