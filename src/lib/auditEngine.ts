import type {
  AuditEvaluation,
  BudgetEntry,
  DepartmentChargeback,
  DepartmentSimulationRow,
  EvaluatedSession,
  MonthlyProjectionPoint,
  ParsedAuditDataset,
  RateCardEntry,
  SampleScenarioId,
  SimulationParams,
  SimulationResult,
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
  scenarioId?: SampleScenarioId | 'custom';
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
  const regionCol = findColumnIndex(usageTable.headers, ['region', 'aws_region', 'zone']);
  const envCol = findColumnIndex(usageTable.headers, ['environment', 'env', 'stage']);
  const ownerCol = findColumnIndex(usageTable.headers, ['owner', 'owner_email', 'maintainer']);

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

    const region =
      regionCol !== -1 && row.values[regionCol]?.trim()
        ? row.values[regionCol].trim()
        : 'us-east-1';
    const environment =
      envCol !== -1 && row.values[envCol]?.trim()
        ? row.values[envCol].trim()
        : 'Production';
    const owner =
      ownerCol !== -1 && row.values[ownerCol]?.trim()
        ? row.values[ownerCol].trim()
        : 'cloud-ops@enterprise.io';

    seenSessionIds.add(sessionId);
    validSessions.push({
      rowNumber: row.rowNumber,
      sessionId,
      clientId,
      serverType,
      minutesUsed: parsedMinutes,
      ratePerMin: rateEntry.ratePerMin,
      sessionCost: roundCurrency(parsedMinutes * rateEntry.ratePerMin),
      region,
      environment,
      owner,
    });
  }

  return {
    datasetLabel: params.datasetLabel ?? 'Custom Uploaded Audit',
    scenarioId: params.scenarioId ?? 'custom',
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
  serverType: string,
  environment: string
): { severity: 'NORMAL' | 'WARNING' | 'CRITICAL'; recommendation: string } {
  if (minutesUsed <= thresholdMinutes) {
    return {
      severity: 'NORMAL',
      recommendation: 'Within approved runtime policy.',
    };
  }

  const ratio = thresholdMinutes > 0 ? minutesUsed / thresholdMinutes : 2;
  const isNonProd =
    environment.toLowerCase().includes('staging') ||
    environment.toLowerCase().includes('dev') ||
    environment.toLowerCase().includes('sandbox');

  if (
    ratio >= 1.8 ||
    serverType.startsWith('m5.') ||
    serverType.startsWith('c6i.')
  ) {
    return {
      severity: 'CRITICAL',
      recommendation: isNonProd
        ? `Terminate idle ${environment} ${serverType} immediately and enforce an off-hours ${thresholdMinutes}m auto-stop scheduler.`
        : `Terminate or downsize idle ${serverType} immediately and enforce a ${thresholdMinutes}m auto-stop scheduler.`,
    };
  }

  return {
    severity: 'WARNING',
    recommendation: `Verify active workload on ${serverType} (${environment}); enable idle CPU shutdown policy after ${thresholdMinutes}m.`,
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

  const allEvaluated: EvaluatedSession[] = dataset.validSessions.map((s) => {
    const isAnomaly = s.minutesUsed > safeThreshold;
    const excessMinutes = isAnomaly ? s.minutesUsed - safeThreshold : 0;
    const estimatedWaste = isAnomaly
      ? roundCurrency(excessMinutes * s.ratePerMin)
      : 0;
    const { severity, recommendation } = buildShutdownRecommendation(
      s.minutesUsed,
      safeThreshold,
      s.serverType,
      s.environment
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
 * Deterministic What-If FinOps Optimization Simulator:
 * Evaluates auto-stop runtime caps, heavy-tier right-sizing (one step down in rate card),
 * and compute savings plan discounts across all departments and a 12-month forecast.
 */
export function runWhatIfSimulation(
  dataset: ParsedAuditDataset,
  params: SimulationParams
): SimulationResult {
  const sortedTiers = [...dataset.rateCard].sort(
    (a, b) => a.ratePerMin - b.ratePerMin
  );
  const downsizeRateMap = new Map<string, number>();
  for (let i = 0; i < sortedTiers.length; i += 1) {
    const tier = sortedTiers[i];
    // Right-size the top half of tiers (e.g., m5.xlarge -> t3.large, c6i.2xlarge -> m5.xlarge)
    if (i >= Math.max(1, sortedTiers.length - 2) && i > 0) {
      downsizeRateMap.set(tier.serverType, sortedTiers[i - 1].ratePerMin);
    } else {
      downsizeRateMap.set(tier.serverType, tier.ratePerMin);
    }
  }

  const clampedDiscount = Math.min(
    50,
    Math.max(0, Number.isFinite(params.savingsPlanDiscountPct) ? params.savingsPlanDiscountPct : 0)
  );
  const clampedCap = Math.max(
    60,
    Number.isFinite(params.autoStopMinutes) ? Math.round(params.autoStopMinutes) : DEFAULT_THRESHOLD_MINUTES
  );

  const budgetLookup = new Map<string, number>();
  const deptOrder: string[] = [];
  for (const b of dataset.budgets) {
    budgetLookup.set(b.clientId, b.monthlyBudget);
    deptOrder.push(b.clientId);
  }
  for (const s of dataset.validSessions) {
    if (!deptOrder.includes(s.clientId)) {
      deptOrder.push(s.clientId);
    }
  }

  let autoStopSavings = 0;
  let rightSizingSavings = 0;
  let savingsPlanSavings = 0;

  const deptBaseline = new Map<string, number>();
  const deptProjected = new Map<string, number>();

  for (const s of dataset.validSessions) {
    const baseCost = s.sessionCost;
    deptBaseline.set(s.clientId, (deptBaseline.get(s.clientId) ?? 0) + baseCost);

    const cappedMinutes = params.enforceAutoStopCap
      ? Math.min(s.minutesUsed, clampedCap)
      : s.minutesUsed;
    const costAfterCap = roundCurrency(cappedMinutes * s.ratePerMin);
    autoStopSavings += Math.max(0, baseCost - costAfterCap);

    const effectiveRate = params.rightSizeHeavyTiers
      ? (downsizeRateMap.get(s.serverType) ?? s.ratePerMin)
      : s.ratePerMin;
    const costAfterRightSize = roundCurrency(cappedMinutes * effectiveRate);
    rightSizingSavings += Math.max(0, costAfterCap - costAfterRightSize);

    const finalCost = roundCurrency(
      costAfterRightSize * (1 - clampedDiscount / 100)
    );
    savingsPlanSavings += Math.max(0, costAfterRightSize - finalCost);

    deptProjected.set(
      s.clientId,
      (deptProjected.get(s.clientId) ?? 0) + finalCost
    );
  }

  const departmentRows: DepartmentSimulationRow[] = deptOrder.map((clientId) => {
    const hasBudget = budgetLookup.has(clientId);
    const monthlyBudget = budgetLookup.get(clientId) ?? 0;
    const baselineSpend = roundCurrency(deptBaseline.get(clientId) ?? 0);
    const projectedSpend = roundCurrency(deptProjected.get(clientId) ?? 0);
    const savings = roundCurrency(Math.max(0, baselineSpend - projectedSpend));

    const baselineStatus = !hasBudget
      ? 'NO_BUDGET'
      : baselineSpend > monthlyBudget
        ? 'OVER_BUDGET'
        : 'WITHIN_BUDGET';
    const projectedStatus = !hasBudget
      ? 'NO_BUDGET'
      : projectedSpend > monthlyBudget
        ? 'OVER_BUDGET'
        : 'WITHIN_BUDGET';

    return {
      clientId,
      monthlyBudget,
      baselineSpend,
      projectedSpend,
      savings,
      baselineStatus,
      projectedStatus,
      rescuedFromOverrun:
        baselineStatus === 'OVER_BUDGET' && projectedStatus === 'WITHIN_BUDGET',
    };
  });

  const baselineMonthlySpend = roundCurrency(
    departmentRows.reduce((acc, r) => acc + r.baselineSpend, 0)
  );
  const projectedMonthlySpend = roundCurrency(
    departmentRows.reduce((acc, r) => acc + r.projectedSpend, 0)
  );
  const monthlySavings = roundCurrency(
    Math.max(0, baselineMonthlySpend - projectedMonthlySpend)
  );
  const annualizedSavings = roundCurrency(monthlySavings * 12);
  const savingsPct =
    baselineMonthlySpend > 0
      ? Math.round((monthlySavings / baselineMonthlySpend) * 1000) / 10
      : 0;

  const baselineOverrunCount = departmentRows.filter(
    (r) => r.baselineStatus === 'OVER_BUDGET'
  ).length;
  const projectedOverrunCount = departmentRows.filter(
    (r) => r.projectedStatus === 'OVER_BUDGET'
  ).length;
  const rescuedDepartments = departmentRows
    .filter((r) => r.rescuedFromOverrun)
    .map((r) => r.clientId);

  const monthLabels = [
    'M1',
    'M2',
    'M3',
    'M4',
    'M5',
    'M6',
    'M7',
    'M8',
    'M9',
    'M10',
    'M11',
    'M12',
  ];
  const twelveMonthForecast: MonthlyProjectionPoint[] = monthLabels.map(
    (label, idx) => {
      const m = idx + 1;
      const cumulativeBaseline = roundCurrency(baselineMonthlySpend * m);
      const cumulativeProjected = roundCurrency(projectedMonthlySpend * m);
      return {
        month: m,
        label,
        cumulativeBaseline,
        cumulativeProjected,
        cumulativeSavings: roundCurrency(
          Math.max(0, cumulativeBaseline - cumulativeProjected)
        ),
      };
    }
  );

  return {
    baselineMonthlySpend,
    projectedMonthlySpend,
    monthlySavings,
    annualizedSavings,
    savingsPct,
    autoStopSavings: roundCurrency(autoStopSavings),
    rightSizingSavings: roundCurrency(rightSizingSavings),
    savingsPlanSavings: roundCurrency(savingsPlanSavings),
    baselineOverrunCount,
    projectedOverrunCount,
    rescuedDepartments,
    departmentRows,
    twelveMonthForecast,
  };
}

export function buildRemediationRunbook(
  targetAnomalies: EvaluatedSession[],
  thresholdMinutes: number
): { cliScript: string; jsonPlan: string } {
  const lines = [
    '#!/usr/bin/env bash',
    `# Enterprise Cloud Cost Optimizer — Automated Vampire Server Remediation`,
    `# Policy Threshold: ${thresholdMinutes} min | Targets: ${targetAnomalies.length} session(s)`,
    '',
  ];

  for (const item of targetAnomalies) {
    lines.push(
      `# ${item.sessionId} (${item.clientId} · ${item.serverType} · ${item.environment} · Est. Waste $${item.estimatedWaste.toFixed(2)})`
    );
    lines.push(
      `aws ec2 stop-instances --region ${item.region} --instance-ids i-${item.sessionId.toLowerCase()} --dry-run`
    );
    lines.push(
      `aws events put-rule --region ${item.region} --name "finops-autostop-${item.sessionId.toLowerCase()}" --schedule-expression "rate(${thresholdMinutes} minutes)"`
    );
    lines.push('');
  }

  const planObj = {
    generatedAt: new Date().toISOString(),
    policyThresholdMinutes: thresholdMinutes,
    targetCount: targetAnomalies.length,
    totalEstimatedMonthlyRecoveryUsd: roundCurrency(
      targetAnomalies.reduce((acc, s) => acc + s.estimatedWaste, 0)
    ),
    actions: targetAnomalies.map((s) => ({
      sessionId: s.sessionId,
      department: s.clientId,
      serverType: s.serverType,
      region: s.region,
      environment: s.environment,
      owner: s.owner,
      minutesUsed: s.minutesUsed,
      excessMinutes: s.excessMinutes,
      estimatedWasteUsd: s.estimatedWaste,
      severity: s.severity,
      recommendation: s.recommendation,
    })),
  };

  return {
    cliScript: lines.join('\n'),
    jsonPlan: JSON.stringify(planObj, null, 2),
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
