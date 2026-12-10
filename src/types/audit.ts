export type SkipReasonCode =
  | 'DUPLICATE_SESSION_ID'
  | 'INVALID_MINUTES'
  | 'NEGATIVE_OR_ZERO_MINUTES'
  | 'UNKNOWN_SERVER_TYPE'
  | 'MISSING_REQUIRED_FIELD';

export interface RateCardEntry {
  serverType: string;
  ratePerMin: number;
  hourlyRate: number;
}

export interface BudgetEntry {
  clientId: string;
  monthlyBudget: number;
}

export interface ValidatedSession {
  rowNumber: number;
  sessionId: string;
  clientId: string;
  serverType: string;
  minutesUsed: number;
  ratePerMin: number;
  sessionCost: number;
}

export interface EvaluatedSession extends ValidatedSession {
  isAnomaly: boolean;
  statusFlag: 'NORMAL' | 'ANOMALY';
  excessMinutes: number;
  estimatedWaste: number;
  severity: 'NORMAL' | 'WARNING' | 'CRITICAL';
  recommendation: string;
}

export interface SkippedRow {
  source: 'usage_logs.csv' | 'rate_card.csv' | 'budgets.csv';
  rowNumber: number;
  sessionId: string;
  clientId: string;
  serverType: string;
  rawMinutes: string;
  reasonCode: SkipReasonCode;
  reasonMessage: string;
}

export interface DepartmentChargeback {
  clientId: string;
  monthlyBudget: number;
  actualSpend: number;
  variance: number; // monthlyBudget - actualSpend (negative means over budget)
  utilizationPct: number;
  status: 'WITHIN_BUDGET' | 'OVER_BUDGET' | 'NO_BUDGET';
  sessionCount: number;
  anomalyCount: number;
  flaggedWaste: number;
}

export interface AuditKpis {
  totalValidSpend: number;
  totalFlaggedWaste: number;
  wasteSharePct: number;
  activeVampireCount: number;
  longestRuntimeMinutes: number;
  budgetOverrunCount: number;
  totalDepartments: number;
  validSessionCount: number;
  skippedRowCount: number;
}

export interface ParsedAuditDataset {
  datasetLabel: string;
  loadedAt: string;
  rawCsvs: {
    usageCsv: string;
    rateCardCsv: string;
    budgetsCsv: string;
  };
  rateCard: RateCardEntry[];
  budgets: BudgetEntry[];
  validSessions: ValidatedSession[];
  skippedRows: SkippedRow[];
  totalInputUsageRows: number;
}

export interface AuditEvaluation {
  thresholdMinutes: number;
  departmentFilter: string;
  departmentsList: string[];
  kpis: AuditKpis;
  chargebacks: DepartmentChargeback[];
  sessions: EvaluatedSession[];
  anomalies: EvaluatedSession[];
}
