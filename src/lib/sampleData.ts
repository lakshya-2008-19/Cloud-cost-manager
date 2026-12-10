export const SAMPLE_RATE_CARD_CSV = `server_type,rate_per_min
t3.small,0.02
t3.medium,0.05
t3.large,0.15
m5.xlarge,0.25`;

export const SAMPLE_BUDGETS_CSV = `client_id,monthly_budget
DEPT-ENG,400
DEPT-MKTG,100
DEPT-DATA,300`;

export const SAMPLE_USAGE_LOGS_CSV = `session_id,client_id,server_type,minutes_used
SES-1001,DEPT-ENG,t3.medium,480
SES-1002,DEPT-ENG,t3.large,1440
SES-1003,DEPT-ENG,m5.xlarge,2880
SES-1001,DEPT-ENG,t3.medium,480
SES-1004,DEPT-MKTG,t3.small,620
SES-1005,DEPT-MKTG,t3.medium,1920
SES-1006,DEPT-DATA,t3.large,960
SES-1007,DEPT-DATA,t3.medium,1800
SES-1008,DEPT-ENG,t3.small,360
SES-1009,DEPT-DATA,t3.large,five_hundred
SES-1010,DEPT-MKTG,t3.small,-120
SES-1011,DEPT-ENG,p3.unknown,720`;

export const CSV_TEMPLATES = {
  rate_card: SAMPLE_RATE_CARD_CSV,
  budgets: SAMPLE_BUDGETS_CSV,
  usage_logs: `session_id,client_id,server_type,minutes_used
SES-2001,DEPT-ENG,t3.medium,480
SES-2002,DEPT-ENG,t3.large,1440
SES-2003,DEPT-ENG,m5.xlarge,2880
SES-2004,DEPT-MKTG,t3.small,540
SES-2005,DEPT-DATA,t3.large,1680`,
} as const;
