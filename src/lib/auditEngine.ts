import type {
  AuditEvaluation,
  BudgetEntry,
  DepartmentChargeback,
  EvaluatedSession,
  ParsedAuditDataset,
  RateCardEntry,
  SkippedRow,
  ValidatedSession,
} from '../types/audit';

export const DEFAULT_THRESHOLD_MINUTES = 1440;
export const MAX_CSV_ROWS = 25000;

export interface CsvTable {
  headers: string[];
  rows: Array<{ rowNumber: number; values: string[] }>;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted commas, escaped quotes,
 * BOM stripping, and mixed CRLF/LF line endings without fragile regexes.
 */
export function parseCsv(input: string): CsvTable {
  const cleaned = input.replace(/^\uFEFF/, '');
  const records: Array<{ rowNumber: number; values: string[] }> = [];

  let currentField = '';
  let currentRow: string[] = [];
  let inQuotes = false;
  let lineNumber = 1;
  let recordStartLine = 1;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        if (ch === '\n') {
          lineNumber += 1;
        }
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && next === '\n') {
        i += 1;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push({ rowNumber: recordStartLine, values: currentRow });
      }
      currentRow = [];
      currentField = '';
      lineNumber += 1;
      recordStartLine = lineNumber;
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      records.push({ rowNumber: recordStartLine, values: currentRow });
    }
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].values.map((h) =>
    h.toLowerCase().replace(/\s+/g, '_')
  );
  const rows = records.slice(1, MAX_CSV_ROWS + 1);
  return { headers, rows };
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const candidate of candidates) {
    const idx = headers.indexOf(candidate);
    if (idx !== -1) {
      return idx;
    }
  }
  return -1;
}

function roundCurrency(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function parseStrictPositiveNumber(raw: string): number | null {
  const normalized = raw.replace(/[$,\s]/g, '');
  if (!normalized || !/^-?\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

export function processAuditCsvs(params: {
  usageCsv: string;
  rateCardCsv: string;
  budgetsCsv: string;
  datasetLabel?: string;
}): ParsedAuditDataset {
  const skippedRows: SkippedRow[] = [];

  // 1. Parse rate_card.csv
  const rateTable = parseCsv(params.rateCardCsv);
  const serverTypeCol = findColumnIndex(rateTable.headers, [
    'server_type',
    'instance_type',
    'tier',
    'server_tier',
  ]);
  const rateCol = findColumnIndex(rateTable.headers, [
    'rate_per_min',
    'cost_per_min',
    'rate',
    'price_per_min',
  ]);

  if (serverTypeCol === -1 || rateCol === -1) {
    throw new Error(
      'rate_card.csv must include "server_type" and "rate_per_min" columns.'
    );
  }

  const rateMap = new Map<string, RateCardEntry>();
  for (const row of rateTable.rows) {
    const serverType = (row.values[serverTypeCol] ?? '').trim();
    const rawRate = (row.values[rateCol] ?? '').trim();
    const parsedRate = parseStrictPositiveNumber(rawRate);

    if (!serverType) {
      skippedRows.push({
        source: 'rate_card.csv',
        rowNumber: row.rowNumber,
        sessionId: '—',
        clientId: '—',
        serverType: '(empty)',
        rawMinutes: rawRate,
        reasonCode: 'MISSING_REQUIRED_FIELD',
        reasonMessage: 'Missing server_type in rate card.',
      });
      continue;
    }
    if (parsedRate === null || parsedRate < 0) {
      skippedRows.push({
        source: 'rate_card.csv',
        rowNumber: row.rowNumber,
        sessionId: '—',
        clientId: '—',
        serverType,
        rawMinutes: rawRate,
        reasonCode: 'INVALID_MINUTES',
        reasonMessage: `Invalid rate_per_min value ("${rawRate}") for ${serverType}.`,
      });
      continue;
    }

    rateMap.set(serverType, {
      serverType,
      ratePerMin: parsedRate,
      hourlyRate: roundCurrency(parsedRate * 60),
    });
  }

  // 2. Parse budgets.csv
  const budgetTable = parseCsv(params.budgetsCsv);
  const budgetClientCol = findColumnIndex(budgetTable.headers, [
    'client_id',
    'department',
    'dept_id',
    'department_id',
  ]);
  const budgetAmountCol = findColumnIndex(budgetTable.headers, [
    'monthly_budget',
    'budget',
    'budget_usd',
    'monthly_limit',
  ]);

  if (budgetClientCol === -1 || budgetAmountCol === -1) {
    throw new Error(
      'budgets.csv must include "client_id" and "monthly_budget" columns.'
    );
  }

  const budgetMap = new Map<string, BudgetEntry>();
  for (const row of budgetTable.rows) {
    const clientId = (row.values[budgetClientCol] ?? '').trim();
    const rawBudget = (row.values[budgetAmountCol] ?? '').trim();
    const parsedBudget = parseStrictPositiveNumber(rawBudget);

    if (!clientId) {
      skippedRows.push({
        source: 'budgets.csv',
        rowNumber: row.rowNumber,
        sessionId: '—',
        clientId: '(empty)',
        serverType: '—',
        rawMinutes: rawBudget,
        reasonCode: 'MISSING_REQUIRED_FIELD',
        reasonMessage: 'Missing client_id in budgets table.',
      });
      continue;
    }
    if (parsedBudget === null || parsedBudget < 0) {
      skippedRows.push({
        source: 'budgets.csv',
        rowNumber: row.rowNumber,
        sessionId: '—',
        clientId,
        serverType: '—',
        rawMinutes: rawBudget,
        reasonCode: 'INVALID_MINUTES',
        reasonMessage: `Invalid monthly_budget value ("${rawBudget}") for ${clientId}.`,
      });
      continue;
    }

    budgetMap.set(clientId, {
      clientId,
      monthlyBudget: roundCurrency(parsedBudget),
    });
  }

  // 3. Parse usage_logs.csv with fault-tolerant validation
  const usageTable = parseCsv(params.usageCsv);
  const sessionCol = findColumnIndex(usageTable.headers, [
    'session_id',
    'id',
    'run_id',
  ]);
  const usageClientCol = findColumnIndex(usageTable.headers, [
    'client_id',
    'department',
    'dept_id',
    'department_id',
  ]);
  const usageServerCol = findColumnIndex(usageTable.headers, [
    'server_type',
    'instance_type',
    'tier',
    'server_tier',
  ]);
  const minutesCol = findColumnIndex(usageTable.headers, [
    'minutes_used',
    'runtime_minutes',
    'minutes',
    'duration_minutes',
  ]);

  if (
    sessionCol === -1 ||
    usageClientCol === -1 ||
    usageServerCol === -1 ||
    minutesCol === -1
  ) {
    throw new Error(
      'usage_logs.csv must include "session_id", "client_id", "server_type", and "minutes_used" columns.'
    );
  }

  const seenSessionIds = new Set<string>();
  const validSessions: ValidatedSession[] = [];

  for (const row of usageTable.rows) {
    const sessionId = (row.values[sessionCol] ?? '').trim();
    const clientId = (row.values[usageClientCol] ?? '').trim();
    const serverType = (row.values[usageServerCol] ?? '').trim();
    const rawMinutes = (row.values[minutesCol] ?? '').trim();

    if (!sessionId || !clientId || !serverType || !rawMinutes) {
      skippedRows.push({
        source: 'usage_logs.csv',
        rowNumber: row.rowNumber,
        sessionId: sessionId || '(empty)',
        clientId: clientId || '(empty)',
        serverType: serverType || '(empty)',
        rawMinutes: rawMinutes || '(empty)',
        reasonCode: 'MISSING_REQUIRED_FIELD',
        reasonMessage: 'Row is missing one or more required fields.',
      });
      continue;
    }

    if (seenSessionIds.has(sessionId)) {
      skippedRows.push({
        source: 'usage_logs.csv',
        rowNumber: row.rowNumber,
        sessionId,
        clientId,
        serverType,
        rawMinutes,
        reasonCode: 'DUPLICATE_SESSION_ID',
        reasonMessage: `Duplicate session_id "${sessionId}" already processed; skipped to prevent double billing.`,
      });
      continue;
    }

    const parsedMinutes = parseStrictPositiveNumber(rawMinutes);
    if (parsedMinutes === null) {
      skippedRows.push({
        source: 'usage_logs.csv',
        rowNumber: row.rowNumber,
        sessionId,
        clientId,
        serverType,
        rawMinutes,
        reasonCode: 'INVALID_MINUTES',
        reasonMessage: `Non-numeric minutes_used value ("${rawMinutes}"); expected a positive number.`,
      });
      continue;
    }

    if (parsedMinutes <= 0) {
      skippedRows.push({
        source: 'usage_logs.csv',
        rowNumber: row.rowNumber,
        sessionId,
        clientId,
        serverType,
        rawMinutes,
        reasonCode: 'NEGATIVE_OR_ZERO_MINUTES',
        reasonMessage: `Invalid runtime (${parsedMinutes} min); minutes_used must be greater than zero.`,
      });
      continue;
    }

    const rateEntry = rateMap.get(serverType);
    if (!rateEntry) {
      skippedRows.push({
        source: 'usage_logs.csv',
        rowNumber: row.rowNumber,
        sessionId,
        clientId,
        serverType,
        rawMinutes,
        reasonCode: 'UNKNOWN_SERVER_TYPE',
        reasonMessage: `Unknown server_type "${serverType}" not defined in rate_card.csv.`,
      });
      continue;
    }

    seenSessionIds.add(sessionId);
    validSessions.push({
      rowNumber: row.rowNumber,
      sessionId,
      clientId,
      serverType,
      minutesUsed: parsedMinutes,
      ratePerMin: rateEntry.ratePerMin,
      sessionCost: roundCurrency(parsedMinutes * rateEntry.ratePerMin),
    });
  }

  return {
    datasetLabel: params.datasetLabel ?? 'Custom Uploaded Audit',
    loadedAt: new Date().toISOString(),
    rawCsvs: {
      usageCsv: params.usageCsv,
      rateCardCsv: params.rateCardCsv,
      budgetsCsv: params.budgetsCsv,
    },
    rateCard: Array.from(rateMap.values()),
    budgets: Array.from(budgetMap.values()),
    validSessions,
    skippedRows,
    totalInputUsageRows: usageTable.rows.length,
  };
}

function buildShutdownRecommendation(
  minutesUsed: number,
  thresholdMinutes: number,
  serverType: string
): { severity: 'NORMAL' | 'WARNING' | 'CRITICAL'; recommendation: string } {
  if (minutesUsed <= thresholdMinutes) {
    return {
      severity: 'NORMAL',
      recommendation: 'Within approved runtime policy.',
    };
  }

  const ratio = thresholdMinutes > 0 ? minutesUsed / thresholdMinutes : 2;
  if (ratio >= 1.8 || serverType.startsWith('m5.')) {
    return {
      severity: 'CRITICAL',
      recommendation: `Terminate idle ${serverType} instance immediately and enforce a ${thresholdMinutes}m auto-stop scheduler.`,
    };
  }

  return {
    severity: 'WARNING',
    recommendation: `Verify active workload on ${serverType}; enable idle CPU shutdown policy after ${thresholdMinutes}m.`,
  };
}

export function evaluateAuditDataset(
  dataset: ParsedAuditDataset,
  thresholdMinutes: number = DEFAULT_THRESHOLD_MINUTES,
  departmentFilter: string = 'ALL'
): AuditEvaluation {
  const safeThreshold =
    Number.isFinite(thresholdMinutes) && thresholdMinutes >= 0
      ? Math.round(thresholdMinutes)
      : DEFAULT_THRESHOLD_MINUTES;

  const budgetLookup = new Map<string, number>();
  const deptSet = new Set<string>();
  for (const b of dataset.budgets) {
    budgetLookup.set(b.clientId, b.monthlyBudget);
    deptSet.add(b.clientId);
  }
  for (const s of dataset.validSessions) {
    deptSet.add(s.clientId);
  }
  const departmentsList = Array.from(deptSet);

  const activeFilter =
    departmentFilter && departmentFilter !== 'ALL' && deptSet.has(departmentFilter)
      ? departmentFilter
      : 'ALL';

  // Evaluate all sessions first
  const allEvaluated: EvaluatedSession[] = dataset.validSessions.map((s) => {
    const isAnomaly = s.minutesUsed > safeThreshold;
    const excessMinutes = isAnomaly ? s.minutesUsed - safeThreshold : 0;
    const estimatedWaste = isAnomaly
      ? roundCurrency(excessMinutes * s.ratePerMin)
      : 0;
    const { severity, recommendation } = buildShutdownRecommendation(
      s.minutesUsed,
      safeThreshold,
      s.serverType
    );

    return {
      ...s,
      isAnomaly,
      statusFlag: isAnomaly ? 'ANOMALY' : 'NORMAL',
      excessMinutes,
      estimatedWaste,
      severity,
      recommendation,
    };
  });

  const filteredSessions =
    activeFilter === 'ALL'
      ? allEvaluated
      : allEvaluated.filter((s) => s.clientId === activeFilter);

  const targetDepartments =
    activeFilter === 'ALL' ? departmentsList : [activeFilter];

  const chargebacks: DepartmentChargeback[] = targetDepartments.map(
    (clientId) => {
      const deptSessions = allEvaluated.filter((s) => s.clientId === clientId);
      const actualSpend = roundCurrency(
        deptSessions.reduce((acc, s) => acc + s.sessionCost, 0)
      );
      const anomalySessions = deptSessions.filter((s) => s.isAnomaly);
      const flaggedWaste = roundCurrency(
        anomalySessions.reduce((acc, s) => acc + s.estimatedWaste, 0)
      );
      const hasBudget = budgetLookup.has(clientId);
      const monthlyBudget = budgetLookup.get(clientId) ?? 0;
      const variance = roundCurrency(monthlyBudget - actualSpend);
      const utilizationPct =
        monthlyBudget > 0
          ? Math.round((actualSpend / monthlyBudget) * 1000) / 10
          : actualSpend > 0
            ? 100
            : 0;

      const status: DepartmentChargeback['status'] = !hasBudget
        ? 'NO_BUDGET'
        : actualSpend > monthlyBudget
          ? 'OVER_BUDGET'
          : 'WITHIN_BUDGET';

      return {
        clientId,
        monthlyBudget,
        actualSpend,
        variance,
        utilizationPct,
        status,
        sessionCount: deptSessions.length,
        anomalyCount: anomalySessions.length,
        flaggedWaste,
      };
    }
  );

  const anomalies = filteredSessions
    .filter((s) => s.isAnomaly)
    .sort((a, b) => b.estimatedWaste - a.estimatedWaste || b.minutesUsed - a.minutesUsed);

  const totalValidSpend = roundCurrency(
    filteredSessions.reduce((acc, s) => acc + s.sessionCost, 0)
  );
  const totalFlaggedWaste = roundCurrency(
    anomalies.reduce((acc, s) => acc + s.estimatedWaste, 0)
  );
  const wasteSharePct =
    totalValidSpend > 0
      ? Math.round((totalFlaggedWaste / totalValidSpend) * 1000) / 10
      : 0;
  const longestRuntimeMinutes = filteredSessions.reduce(
    (max, s) => Math.max(max, s.minutesUsed),
    0
  );
  const budgetOverrunCount = chargebacks.filter(
    (c) => c.status === 'OVER_BUDGET'
  ).length;

  return {
    thresholdMinutes: safeThreshold,
    departmentFilter: activeFilter,
    departmentsList,
    kpis: {
      totalValidSpend,
      totalFlaggedWaste,
      wasteSharePct,
      activeVampireCount: anomalies.length,
      longestRuntimeMinutes,
      budgetOverrunCount,
      totalDepartments: chargebacks.length,
      validSessionCount: filteredSessions.length,
      skippedRowCount: dataset.skippedRows.length,
    },
    chargebacks,
    sessions: filteredSessions,
    anomalies,
  };
}

/**
 * Neutralizes CSV formula injection for spreadsheet apps (Excel, Google Sheets)
 * on textual cells while keeping numeric values pure.
 */
export function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const str = String(value ?? '');
  const isPlainNegativeNumber = /^-\d+(\.\d+)?$/.test(str);
  const formulaPrefix = /^[=+\-@\t\r]/;
  const safeStr =
    !isPlainNegativeNumber && formulaPrefix.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

export function generateInvoicesCsv(evaluation: AuditEvaluation): string {
  const headers = [
    'record_type',
    'session_id',
    'client_id',
    'server_type',
    'minutes_used',
    'rate_per_min',
    'calculated_cost_usd',
    'excess_minutes',
    'estimated_waste_usd',
    'monthly_budget_usd',
    'budget_variance_usd',
    'status_flag',
  ];

  const lines: string[] = [headers.join(',')];

  for (const session of evaluation.sessions) {
    lines.push(
      [
        'SESSION',
        session.sessionId,
        session.clientId,
        session.serverType,
        session.minutesUsed,
        session.ratePerMin.toFixed(2),
        session.sessionCost.toFixed(2),
        session.excessMinutes,
        session.estimatedWaste.toFixed(2),
        '',
        '',
        session.statusFlag,
      ]
        .map((cell) => escapeCsvCell(cell))
        .join(',')
    );
  }

  for (const dept of evaluation.chargebacks) {
    lines.push(
      [
        'DEPARTMENT_TOTAL',
        'ALL_SESSIONS',
        dept.clientId,
        `${dept.sessionCount} sessions`,
        '',
        '',
        dept.actualSpend.toFixed(2),
        '',
        dept.flaggedWaste.toFixed(2),
        dept.monthlyBudget.toFixed(2),
        dept.variance.toFixed(2),
        dept.status,
      ]
        .map((cell) => escapeCsvCell(cell))
        .join(',')
    );
  }

  const totalBudget = roundCurrency(
    evaluation.chargebacks.reduce((acc, c) => acc + c.monthlyBudget, 0)
  );
  const totalVariance = roundCurrency(
    totalBudget - evaluation.kpis.totalValidSpend
  );

  lines.push(
    [
      'GRAND_TOTAL',
      `${evaluation.kpis.validSessionCount} valid`,
      evaluation.departmentFilter,
      `threshold_${evaluation.thresholdMinutes}m`,
      '',
      '',
      evaluation.kpis.totalValidSpend.toFixed(2),
      '',
      evaluation.kpis.totalFlaggedWaste.toFixed(2),
      totalBudget.toFixed(2),
      totalVariance.toFixed(2),
      evaluation.kpis.budgetOverrunCount > 0 ? 'OVERRUN_ALERT' : 'HEALTHY',
    ]
      .map((cell) => escapeCsvCell(cell))
      .join(',')
  );

  return lines.join('\r\n') + '\r\n';
}
