import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRemediationRunbook,
  DEFAULT_THRESHOLD_MINUTES,
  escapeCsvCell,
  evaluateAuditDataset,
  generateInvoicesCsv,
  parseCsv,
  processAuditCsvs,
  runWhatIfSimulation,
} from './auditEngine';
import {
  getSampleScenarioData,
  SAMPLE_BUDGETS_CSV,
  SAMPLE_RATE_CARD_CSV,
  SAMPLE_USAGE_LOGS_CSV,
} from './sampleData';

test('parseCsv handles quotes, commas inside quotes, and CRLF', () => {
  const table = parseCsv(
    'session_id,client_id,note\r\nSES-1,DEPT-ENG,"batch, nightly"\r\nSES-2,DEPT-DATA,"quoted ""ok"""\r\n'
  );
  assert.deepEqual(table.headers, ['session_id', 'client_id', 'note']);
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[0].values[2], 'batch, nightly');
  assert.equal(table.rows[1].values[2], 'quoted "ok"');
});

test('processAuditCsvs skips duplicates, non-numeric, negative, and unknown server rows gracefully', () => {
  const dataset = processAuditCsvs({
    usageCsv: SAMPLE_USAGE_LOGS_CSV,
    rateCardCsv: SAMPLE_RATE_CARD_CSV,
    budgetsCsv: SAMPLE_BUDGETS_CSV,
    datasetLabel: 'Sample Audit',
  });

  assert.equal(dataset.totalInputUsageRows, 12);
  assert.equal(dataset.validSessions.length, 8);
  assert.equal(dataset.skippedRows.length, 4);

  const reasonCodes = dataset.skippedRows.map((r) => r.reasonCode);
  assert.ok(reasonCodes.includes('DUPLICATE_SESSION_ID'));
  assert.ok(reasonCodes.includes('INVALID_MINUTES'));
  assert.ok(reasonCodes.includes('NEGATIVE_OR_ZERO_MINUTES'));
  assert.ok(reasonCodes.includes('UNKNOWN_SERVER_TYPE'));

  // Optional metadata parsed from default sample
  assert.equal(dataset.validSessions[2].region, 'us-west-2');
  assert.equal(dataset.validSessions[2].environment, 'Staging');
});

test('processAuditCsvs stays backwards-compatible with minimal 4-column CSVs', () => {
  const minimalUsage = `session_id,client_id,server_type,minutes_used
MIN-1,DEPT-ENG,t3.small,100`;
  const dataset = processAuditCsvs({
    usageCsv: minimalUsage,
    rateCardCsv: SAMPLE_RATE_CARD_CSV,
    budgetsCsv: SAMPLE_BUDGETS_CSV,
  });
  assert.equal(dataset.validSessions.length, 1);
  assert.equal(dataset.validSessions[0].region, 'us-east-1');
  assert.equal(dataset.validSessions[0].environment, 'Production');
});

test('evaluateAuditDataset calculates exact KPIs, boundary 1440m behavior, and department chargebacks', () => {
  const dataset = processAuditCsvs({
    usageCsv: SAMPLE_USAGE_LOGS_CSV,
    rateCardCsv: SAMPLE_RATE_CARD_CSV,
    budgetsCsv: SAMPLE_BUDGETS_CSV,
  });

  const evalDefault = evaluateAuditDataset(
    dataset,
    DEFAULT_THRESHOLD_MINUTES,
    'ALL'
  );

  assert.equal(evalDefault.kpis.totalValidSpend, 1309.6);
  const boundarySession = evalDefault.sessions.find(
    (s) => s.sessionId === 'SES-1002'
  );
  assert.equal(boundarySession?.statusFlag, 'NORMAL');
  assert.equal(boundarySession?.estimatedWaste, 0);

  assert.equal(evalDefault.kpis.activeVampireCount, 3);
  assert.equal(evalDefault.kpis.totalFlaggedWaste, 402);
  assert.equal(evalDefault.kpis.budgetOverrunCount, 2);

  const evalLower = evaluateAuditDataset(dataset, 1200, 'ALL');
  const boundaryNow = evalLower.sessions.find(
    (s) => s.sessionId === 'SES-1002'
  );
  assert.equal(boundaryNow?.statusFlag, 'ANOMALY');
  assert.equal(boundaryNow?.excessMinutes, 240);
  assert.equal(boundaryNow?.estimatedWaste, 36);
  assert.equal(evalLower.kpis.activeVampireCount, 4);
});

test('runWhatIfSimulation models auto-stop cap, right-sizing, savings plans, and rescued departments', () => {
  const dataset = processAuditCsvs({
    usageCsv: SAMPLE_USAGE_LOGS_CSV,
    rateCardCsv: SAMPLE_RATE_CARD_CSV,
    budgetsCsv: SAMPLE_BUDGETS_CSV,
  });

  const sim = runWhatIfSimulation(dataset, {
    enforceAutoStopCap: true,
    autoStopMinutes: 1440,
    rightSizeHeavyTiers: true,
    savingsPlanDiscountPct: 20,
  });

  assert.equal(sim.baselineMonthlySpend, 1309.6);
  assert.equal(sim.autoStopSavings, 402);
  assert.ok(sim.rightSizingSavings > 0);
  assert.ok(sim.savingsPlanSavings > 0);
  assert.ok(sim.projectedMonthlySpend < sim.baselineMonthlySpend);
  assert.equal(sim.annualizedSavings, Math.round(sim.monthlySavings * 12 * 100) / 100);
  assert.equal(sim.twelveMonthForecast.length, 12);
  assert.ok(sim.rescuedDepartments.includes('DEPT-MKTG'));
  assert.equal(sim.projectedOverrunCount, 0);
});

test('additional FinOps demo scenarios load cleanly with distinct profiles', () => {
  const bf = getSampleScenarioData('black-friday');
  const bfDataset = processAuditCsvs({ ...bf, scenarioId: 'black-friday' });
  assert.equal(bfDataset.validSessions.length, 10);
  assert.equal(bfDataset.skippedRows.length, 5);

  const opt = getSampleScenarioData('post-optimization');
  const optDataset = processAuditCsvs({ ...opt, scenarioId: 'post-optimization' });
  const optEval = evaluateAuditDataset(optDataset, 1440, 'ALL');
  assert.equal(optDataset.skippedRows.length, 0);
  assert.equal(optEval.kpis.activeVampireCount, 0);
  assert.equal(optEval.kpis.budgetOverrunCount, 0);
});

test('buildRemediationRunbook outputs executable CLI and structured JSON plan', () => {
  const dataset = processAuditCsvs({
    usageCsv: SAMPLE_USAGE_LOGS_CSV,
    rateCardCsv: SAMPLE_RATE_CARD_CSV,
    budgetsCsv: SAMPLE_BUDGETS_CSV,
  });
  const evaluation = evaluateAuditDataset(dataset, 1440, 'ALL');
  const runbook = buildRemediationRunbook(evaluation.anomalies, 1440);
  assert.ok(runbook.cliScript.includes('aws ec2 stop-instances'));
  assert.ok(runbook.cliScript.includes('i-ses-1003'));
  const parsed = JSON.parse(runbook.jsonPlan);
  assert.equal(parsed.targetCount, 3);
  assert.equal(parsed.totalEstimatedMonthlyRecoveryUsd, 402);
});

test('generateInvoicesCsv formats itemized sessions, totals, flags, and sanitizes formula payloads', () => {
  const dataset = processAuditCsvs({
    usageCsv: SAMPLE_USAGE_LOGS_CSV,
    rateCardCsv: SAMPLE_RATE_CARD_CSV,
    budgetsCsv: SAMPLE_BUDGETS_CSV,
  });
  const evaluation = evaluateAuditDataset(dataset, 1440, 'ALL');
  const csv = generateInvoicesCsv(evaluation);

  assert.ok(csv.includes('record_type,session_id,client_id,server_type'));
  assert.ok(csv.includes('SESSION,SES-1003,DEPT-ENG,m5.xlarge,2880,0.25,720.00,1440,360.00,,,ANOMALY'));
  assert.ok(csv.includes('DEPARTMENT_TOTAL,ALL_SESSIONS,DEPT-DATA'));
  assert.ok(csv.includes('GRAND_TOTAL,8 valid,ALL'));

  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+1+2'), "'+1+2");
  assert.equal(escapeCsvCell('-1+2'), "'-1+2");
  assert.equal(escapeCsvCell('-567.20'), '-567.20');
  assert.equal(escapeCsvCell(-42.5), '-42.5');
});
