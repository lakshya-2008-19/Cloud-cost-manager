"""Deterministic sample audit scenarios and CSV templates for the FinOps engine."""

from __future__ import annotations

from typing import Dict, List, TypedDict


class SampleScenarioMeta(TypedDict):
    id: str
    label: str
    shortLabel: str
    description: str


class SampleScenarioBundle(TypedDict):
    datasetLabel: str
    usageCsv: str
    rateCardCsv: str
    budgetsCsv: str


SAMPLE_SCENARIOS: List[SampleScenarioMeta] = [
    {
        "id": "default",
        "label": "Q4 Enterprise Audit (Default)",
        "shortLabel": "Q4 Default",
        "description": (
            "Standard 3-department audit featuring 480m normal, 1440m boundary, "
            "2880m vampire spike, and 4 fault-tolerant skipped rows."
        ),
    },
    {
        "id": "black-friday",
        "label": "Black Friday Surge Audit",
        "shortLabel": "Peak Surge",
        "description": (
            "High-volume 4-department surge with multi-region compute spikes, "
            "staging leaks, and 5 malformed ingestion rows."
        ),
    },
    {
        "id": "post-optimization",
        "label": "Post-Optimization Clean Run",
        "shortLabel": "Optimized",
        "description": (
            "Healthy post-remediation billing cycle after 24h auto-stop policies "
            "and right-sizing: zero vampire spikes, all budgets green."
        ),
    },
]

SAMPLE_RATE_CARD_CSV = """server_type,rate_per_min
t3.small,0.02
t3.medium,0.05
t3.large,0.15
m5.xlarge,0.25"""

SAMPLE_BUDGETS_CSV = """client_id,monthly_budget
DEPT-ENG,400
DEPT-MKTG,100
DEPT-DATA,300"""

SAMPLE_USAGE_LOGS_CSV = """session_id,client_id,server_type,minutes_used,region,environment,owner
SES-1001,DEPT-ENG,t3.medium,480,us-east-1,Production,m.chen@acme.io
SES-1002,DEPT-ENG,t3.large,1440,us-east-1,Production,a.patel@acme.io
SES-1003,DEPT-ENG,m5.xlarge,2880,us-west-2,Staging,d.kim@acme.io
SES-1001,DEPT-ENG,t3.medium,480,us-east-1,Production,m.chen@acme.io
SES-1004,DEPT-MKTG,t3.small,620,us-east-1,Production,l.garcia@acme.io
SES-1005,DEPT-MKTG,t3.medium,1920,eu-central-1,Dev/Sandbox,j.brooks@acme.io
SES-1006,DEPT-DATA,t3.large,960,us-west-2,Production,r.nair@acme.io
SES-1007,DEPT-DATA,t3.medium,1800,us-west-2,Staging,s.okafor@acme.io
SES-1008,DEPT-ENG,t3.small,360,eu-central-1,Dev/Sandbox,m.chen@acme.io
SES-1009,DEPT-DATA,t3.large,five_hundred,us-west-2,Staging,r.nair@acme.io
SES-1010,DEPT-MKTG,t3.small,-120,us-east-1,Dev/Sandbox,l.garcia@acme.io
SES-1011,DEPT-ENG,p3.unknown,720,us-east-1,Production,a.patel@acme.io"""

BLACK_FRIDAY_RATE_CARD_CSV = """server_type,rate_per_min
t3.small,0.02
t3.medium,0.05
t3.large,0.15
m5.xlarge,0.25
c6i.2xlarge,0.42"""

BLACK_FRIDAY_BUDGETS_CSV = """client_id,monthly_budget
DEPT-ENG,900
DEPT-MKTG,350
DEPT-DATA,750
DEPT-PLATFORM,1200"""

BLACK_FRIDAY_USAGE_CSV = """session_id,client_id,server_type,minutes_used,region,environment,owner
BF-2001,DEPT-ENG,m5.xlarge,3120,us-east-1,Staging,d.kim@acme.io
BF-2002,DEPT-ENG,t3.large,1440,us-east-1,Production,a.patel@acme.io
BF-2003,DEPT-ENG,t3.medium,840,us-west-2,Production,m.chen@acme.io
BF-2004,DEPT-MKTG,t3.large,2160,us-east-1,Production,l.garcia@acme.io
BF-2005,DEPT-MKTG,t3.medium,780,eu-central-1,Production,j.brooks@acme.io
BF-2006,DEPT-DATA,c6i.2xlarge,1980,us-west-2,Dev/Sandbox,r.nair@acme.io
BF-2007,DEPT-DATA,t3.large,1100,us-west-2,Production,s.okafor@acme.io
BF-2008,DEPT-PLATFORM,c6i.2xlarge,1320,us-east-1,Production,k.singh@acme.io
BF-2009,DEPT-PLATFORM,m5.xlarge,2400,eu-central-1,Staging,k.singh@acme.io
BF-2010,DEPT-PLATFORM,t3.medium,600,us-east-1,Production,t.ross@acme.io
BF-2001,DEPT-ENG,m5.xlarge,3120,us-east-1,Staging,d.kim@acme.io
BF-2011,DEPT-DATA,t3.large,two_thousand,us-west-2,Production,r.nair@acme.io
BF-2012,DEPT-MKTG,t3.small,-45,us-east-1,Dev/Sandbox,l.garcia@acme.io
BF-2013,DEPT-PLATFORM,g5.unlisted,900,us-east-1,Staging,k.singh@acme.io
BF-2014,DEPT-ENG,t3.small,0,us-west-2,Dev/Sandbox,m.chen@acme.io"""

POST_OPT_USAGE_CSV = """session_id,client_id,server_type,minutes_used,region,environment,owner
OPT-3001,DEPT-ENG,t3.medium,480,us-east-1,Production,m.chen@acme.io
OPT-3002,DEPT-ENG,t3.large,1200,us-east-1,Production,a.patel@acme.io
OPT-3003,DEPT-ENG,t3.large,960,us-west-2,Staging,d.kim@acme.io
OPT-3004,DEPT-MKTG,t3.small,620,us-east-1,Production,l.garcia@acme.io
OPT-3005,DEPT-MKTG,t3.medium,1080,eu-central-1,Dev/Sandbox,j.brooks@acme.io
OPT-3006,DEPT-DATA,t3.large,960,us-west-2,Production,r.nair@acme.io
OPT-3007,DEPT-DATA,t3.medium,1260,us-west-2,Staging,s.okafor@acme.io
OPT-3008,DEPT-ENG,t3.small,360,eu-central-1,Dev/Sandbox,m.chen@acme.io"""

CSV_TEMPLATES: Dict[str, str] = {
    "rate_card": SAMPLE_RATE_CARD_CSV,
    "budgets": SAMPLE_BUDGETS_CSV,
    "usage_logs": """session_id,client_id,server_type,minutes_used,region,environment,owner
SES-2001,DEPT-ENG,t3.medium,480,us-east-1,Production,eng-ops@acme.io
SES-2002,DEPT-ENG,t3.large,1440,us-east-1,Production,eng-ops@acme.io
SES-2003,DEPT-ENG,m5.xlarge,2880,us-west-2,Staging,eng-ops@acme.io
SES-2004,DEPT-MKTG,t3.small,540,us-east-1,Production,mktg-ops@acme.io
SES-2005,DEPT-DATA,t3.large,1680,us-west-2,Staging,data-ops@acme.io""",
}


def get_sample_scenario_data(scenario_id: str = "default") -> SampleScenarioBundle:
    if scenario_id == "black-friday":
        return {
            "datasetLabel": "Black Friday Surge Audit (Peak Traffic Cycle)",
            "usageCsv": BLACK_FRIDAY_USAGE_CSV,
            "rateCardCsv": BLACK_FRIDAY_RATE_CARD_CSV,
            "budgetsCsv": BLACK_FRIDAY_BUDGETS_CSV,
        }
    if scenario_id == "post-optimization":
        return {
            "datasetLabel": "Post-Optimization Clean Run (Enforced 24h Auto-Stop)",
            "usageCsv": POST_OPT_USAGE_CSV,
            "rateCardCsv": SAMPLE_RATE_CARD_CSV,
            "budgetsCsv": SAMPLE_BUDGETS_CSV,
        }
    return {
        "datasetLabel": "Enterprise Sample Audit (Q4 Billing Cycle)",
        "usageCsv": SAMPLE_USAGE_LOGS_CSV,
        "rateCardCsv": SAMPLE_RATE_CARD_CSV,
        "budgetsCsv": SAMPLE_BUDGETS_CSV,
    }
