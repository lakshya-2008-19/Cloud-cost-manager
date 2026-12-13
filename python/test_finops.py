"""Comprehensive Python 3.11 unit & HTTP integration tests for the FinOps engine."""

from __future__ import annotations

import json
import os
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from python.app import create_server
from python.audit_engine import (
    DEFAULT_THRESHOLD_MINUTES,
    build_remediation_runbook,
    escape_csv_cell,
    evaluate_audit_dataset,
    generate_invoices_csv,
    parse_csv,
    process_audit_csvs,
    run_what_if_simulation,
)
from python.auth_store import AuthError, AuthStore
from python.sample_data import (
    SAMPLE_BUDGETS_CSV,
    SAMPLE_RATE_CARD_CSV,
    SAMPLE_USAGE_LOGS_CSV,
    get_sample_scenario_data,
)


class AuditEngineTests(unittest.TestCase):
    def test_rfc4180_csv_parser_quotes_bom_and_crlf(self) -> None:
        csv_text = '\ufeffsession_id,client_id,note\r\nSES-1,"DEPT,ENG","Hello ""World"""\r\n\r\nSES-2,DEPT-DATA,Plain'
        table = parse_csv(csv_text)
        self.assertEqual(table["headers"], ["session_id", "client_id", "note"])
        self.assertEqual(len(table["rows"]), 2)
        self.assertEqual(table["rows"][0]["rowNumber"], 2)
        self.assertEqual(table["rows"][0]["values"], ["SES-1", "DEPT,ENG", 'Hello "World"'])
        self.assertEqual(table["rows"][1]["rowNumber"], 4)

    def test_fault_tolerant_validation_and_default_kpis(self) -> None:
        dataset = process_audit_csvs(
            usage_csv=SAMPLE_USAGE_LOGS_CSV,
            rate_card_csv=SAMPLE_RATE_CARD_CSV,
            budgets_csv=SAMPLE_BUDGETS_CSV,
            dataset_label="Q4 Default",
            scenario_id="default",
        )
        self.assertEqual(dataset["totalInputUsageRows"], 12)
        self.assertEqual(len(dataset["validSessions"]), 8)
        self.assertEqual(len(dataset["skippedRows"]), 4)

        skip_codes = {r["sessionId"]: r["reasonCode"] for r in dataset["skippedRows"]}
        self.assertEqual(skip_codes["SES-1001"], "DUPLICATE_SESSION_ID")
        self.assertEqual(skip_codes["SES-1009"], "INVALID_MINUTES")
        self.assertEqual(skip_codes["SES-1010"], "NEGATIVE_OR_ZERO_MINUTES")
        self.assertEqual(skip_codes["SES-1011"], "UNKNOWN_SERVER_TYPE")

        evaluation = evaluate_audit_dataset(dataset, DEFAULT_THRESHOLD_MINUTES, "ALL")
        self.assertAlmostEqual(evaluation["kpis"]["totalValidSpend"], 1309.60, places=2)
        self.assertAlmostEqual(evaluation["kpis"]["totalFlaggedWaste"], 402.00, places=2)
        self.assertEqual(evaluation["kpis"]["activeVampireCount"], 3)
        self.assertEqual(evaluation["kpis"]["budgetOverrunCount"], 2)

        # Boundary check: 1440m is NORMAL at 1440m policy
        ses_1002 = next(s for s in evaluation["sessions"] if s["sessionId"] == "SES-1002")
        self.assertEqual(ses_1002["minutesUsed"], 1440)
        self.assertEqual(ses_1002["statusFlag"], "NORMAL")
        self.assertFalse(ses_1002["isAnomaly"])

        # Lowering threshold to 1439m flips SES-1002 to ANOMALY
        strict_eval = evaluate_audit_dataset(dataset, 1439, "ALL")
        strict_1002 = next(s for s in strict_eval["sessions"] if s["sessionId"] == "SES-1002")
        self.assertEqual(strict_1002["statusFlag"], "ANOMALY")
        self.assertEqual(strict_1002["excessMinutes"], 1)

    def test_all_three_sample_scenarios(self) -> None:
        bf = get_sample_scenario_data("black-friday")
        bf_ds = process_audit_csvs(bf["usageCsv"], bf["rateCardCsv"], bf["budgetsCsv"], bf["datasetLabel"], "black-friday")
        self.assertEqual(len(bf_ds["skippedRows"]), 5)
        self.assertEqual(len(bf_ds["validSessions"]), 10)

        opt = get_sample_scenario_data("post-optimization")
        opt_ds = process_audit_csvs(opt["usageCsv"], opt["rateCardCsv"], opt["budgetsCsv"], opt["datasetLabel"], "post-optimization")
        opt_eval = evaluate_audit_dataset(opt_ds, DEFAULT_THRESHOLD_MINUTES, "ALL")
        self.assertEqual(opt_eval["kpis"]["activeVampireCount"], 0)
        self.assertEqual(opt_eval["kpis"]["budgetOverrunCount"], 0)

    def test_what_if_simulation_and_rescued_departments(self) -> None:
        dataset = process_audit_csvs(
            SAMPLE_USAGE_LOGS_CSV,
            SAMPLE_RATE_CARD_CSV,
            SAMPLE_BUDGETS_CSV,
        )
        sim = run_what_if_simulation(
            dataset,
            {
                "enforceAutoStopCap": True,
                "autoStopMinutes": 960,
                "rightSizeHeavyTiers": True,
                "savingsPlanDiscountPct": 36,
            },
        )
        self.assertAlmostEqual(sim["baselineMonthlySpend"], 1309.60, places=2)
        self.assertLess(sim["projectedMonthlySpend"], sim["baselineMonthlySpend"])
        self.assertGreater(sim["autoStopSavings"], 0)
        self.assertGreater(sim["rightSizingSavings"], 0)
        self.assertGreater(sim["savingsPlanSavings"], 0)
        self.assertEqual(len(sim["twelveMonthForecast"]), 12)
        self.assertIn("DEPT-MKTG", sim["rescuedDepartments"])

    def test_remediation_runbook_and_csv_formula_sanitization(self) -> None:
        dataset = process_audit_csvs(
            SAMPLE_USAGE_LOGS_CSV,
            SAMPLE_RATE_CARD_CSV,
            SAMPLE_BUDGETS_CSV,
        )
        evaluation = evaluate_audit_dataset(dataset, 1440, "ALL")
        runbook = build_remediation_runbook(evaluation["anomalies"], 1440)
        self.assertIn("#!/usr/bin/env bash", runbook["cliScript"])
        self.assertIn("aws ec2 stop-instances", runbook["cliScript"])
        parsed_plan = json.loads(runbook["jsonPlan"])
        self.assertEqual(parsed_plan["targetCount"], 3)
        self.assertAlmostEqual(parsed_plan["totalEstimatedMonthlyRecoveryUsd"], 402.00, places=2)

        # CSV injection neutralization
        self.assertEqual(escape_csv_cell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0")
        self.assertEqual(escape_csv_cell("+1+1"), "'+1+1")
        self.assertEqual(escape_csv_cell("@SUM(A1)"), "'@SUM(A1)")
        self.assertEqual(escape_csv_cell("-389.60"), "-389.60")

        csv_out = generate_invoices_csv(evaluation)
        self.assertIn("record_type,session_id,client_id", csv_out)
        self.assertIn("GRAND_TOTAL", csv_out)


class AuthStoreTests(unittest.TestCase):
    def test_register_login_verify_and_logout_scrypt(self) -> None:
        store = AuthStore()
        reg = store.register("analyst@acme.io", "Str0ngPass!", "Ada Analyst", "IT Finance Manager")
        self.assertEqual(reg["user"]["identifier"], "analyst@acme.io")
        self.assertEqual(len(reg["token"]), 64)

        # Verify token
        verified = store.verify_token(reg["token"])
        self.assertIsNotNone(verified)
        assert verified is not None
        self.assertEqual(verified["displayName"], "Ada Analyst")

        # Duplicate registration fails with 409
        with self.assertRaises(AuthError) as ctx:
            store.register("ANALYST@acme.io", "AnotherPass1!")
        self.assertEqual(ctx.exception.status_code, 409)

        # Login with wrong password vs unknown user returns uniform error
        with self.assertRaises(AuthError) as bad_pw:
            store.login("analyst@acme.io", "WrongPass!")
        with self.assertRaises(AuthError) as unknown_user:
            store.login("nobody@acme.io", "WrongPass!")
        self.assertEqual(str(bad_pw.exception), str(unknown_user.exception))

        # Valid login succeeds & logout revokes token
        logged_in = store.login("analyst@acme.io", "Str0ngPass!")
        self.assertIsNotNone(store.verify_token(logged_in["token"]))
        store.logout(logged_in["token"])
        self.assertIsNone(store.verify_token(logged_in["token"]))


class PythonHttpApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        os.environ["FINOPS_QUIET_LOGS"] = "1"
        cls.server = create_server(host="127.0.0.1", port=0, api_only=True)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def _request(
        self,
        method: str,
        path: str,
        payload: dict | None = None,
        headers: dict | None = None,
    ) -> tuple[int, str, dict]:
        req_headers = dict(headers or {})
        data = None
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            req_headers["Content-Type"] = "application/json"
        req = Request(f"{self.base_url}{path}", data=data, headers=req_headers, method=method)
        try:
            with urlopen(req, timeout=5) as resp:
                return resp.status, resp.read().decode("utf-8"), dict(resp.headers)
        except HTTPError as err:
            return err.code, err.read().decode("utf-8"), dict(err.headers)

    def test_health_and_end_to_end_api_routes(self) -> None:
        status, body, _ = self._request("GET", "/api/health")
        self.assertEqual(status, 200)
        health = json.loads(body)
        self.assertTrue(health["ok"])
        self.assertEqual(health["runtime"], "python")

        # Auth lifecycle
        status, body, _ = self._request(
            "POST",
            "/api/auth/register",
            {"identifier": "lead@finops.io", "password": "Password123!", "displayName": "FinOps Lead"},
        )
        self.assertEqual(status, 201)
        token = json.loads(body)["token"]

        status, body, _ = self._request("GET", "/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["user"]["identifier"], "lead@finops.io")

        status, _, _ = self._request("POST", "/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(status, 200)

        status, _, _ = self._request("GET", "/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(status, 401)

        # Audit sample + simulate + remediation + invoice preview + export
        status, body, _ = self._request("GET", "/api/audit/sample?scenario=default&threshold=1440&department=ALL")
        self.assertEqual(status, 200)
        sample = json.loads(body)
        self.assertAlmostEqual(sample["evaluation"]["kpis"]["totalValidSpend"], 1309.60, places=2)

        status, body, _ = self._request(
            "POST",
            "/api/audit/simulate",
            {
                "dataset": sample["dataset"],
                "params": {
                    "enforceAutoStopCap": True,
                    "autoStopMinutes": 1440,
                    "rightSizeHeavyTiers": True,
                    "savingsPlanDiscountPct": 22,
                },
            },
        )
        self.assertEqual(status, 200)
        self.assertGreater(json.loads(body)["simulation"]["monthlySavings"], 0)

        status, body, _ = self._request(
            "POST",
            "/api/audit/remediation",
            {"targetAnomalies": sample["evaluation"]["anomalies"], "thresholdMinutes": 1440},
        )
        self.assertEqual(status, 200)
        self.assertIn("aws ec2 stop-instances", json.loads(body)["cliScript"])

        status, body, _ = self._request(
            "POST",
            "/api/audit/invoice-preview",
            {"evaluation": sample["evaluation"]},
        )
        self.assertEqual(status, 200)
        self.assertIn("GRAND_TOTAL", json.loads(body)["csv"])

        status, body, resp_headers = self._request(
            "POST",
            "/api/audit/export",
            {
                "usageCsv": sample["dataset"]["rawCsvs"]["usageCsv"],
                "rateCardCsv": sample["dataset"]["rawCsvs"]["rateCardCsv"],
                "budgetsCsv": sample["dataset"]["rawCsvs"]["budgetsCsv"],
                "thresholdMinutes": 1440,
                "departmentFilter": "ALL",
            },
        )
        self.assertEqual(status, 200)
        self.assertIn("text/csv", resp_headers.get("Content-Type", ""))
        self.assertIn("record_type,session_id", body)


if __name__ == "__main__":
    unittest.main()
