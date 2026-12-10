import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THRESHOLD_MINUTES,
  escapeCsvCell,
  evaluateAuditDataset,
  generateInvoicesCsv,
  parseCsv,
  processAuditCsvs,
} from './auditEngine';
import {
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

  const unknownRow = dataset.skippedRows.find(
    (r) => r.reasonCode === 'UNKNOWN_SERVER_TYPE'
  );
  assert.equal(unknownRow?.serverType, 'p3.unknown');

  const malformedRow = dataset.skippedRows.find(
    (r) => r.reasonCode === 'INVALID_MINUTES'
  );
  assert.equal(malformedRow?.rawMinutes, 'five_hundred');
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

  // Total Valid Spend = 24 + 216 + 720 + 12.40 + 96 + 144 + 90 + 7.20 = 1309.60
  assert.equal(evalDefault.kpis.totalValidSpend, 1309.6);
  // 1440-min boundary session (SES-1002) is NORMAL at threshold=1440
  const boundarySession = evalDefault.sessions.find(
    (s) => s.sessionId === 'SES-1002'
  );
  assert.equal(boundarySession?.statusFlag, 'NORMAL');
  assert.equal(boundarySession?.estimatedWaste, 0);

  // 3 vampire servers: SES-1003 (2880m -> $360 waste), SES-1005 (1920m -> $24 waste), SES-1007 (1800m -> $18 waste)
  assert.equal(evalDefault.kpis.activeVampireCount, 3);
  assert.equal(evalDefault.kpis.totalFlaggedWaste, 402);
  assert.equal(evalDefault.kpis.budgetOverrunCount, 2);

  // Lowering threshold below 1440 flips boundary session SES-1002 to ANOMALY
  const evalLower = evaluateAuditDataset(dataset, 1200, 'ALL');
  const boundaryNow = evalLower.sessions.find(
    (s) => s.sessionId === 'SES-1002'
  );
  assert.equal(boundaryNow?.statusFlag, 'ANOMALY');
  assert.equal(boundaryNow?.excessMinutes, 240);
  assert.equal(boundaryNow?.estimatedWaste, 36);
  assert.equal(evalLower.kpis.activeVampireCount, 4);
});

test('evaluateAuditDataset scopes metrics correctly when filtered by department', () => {
  const dataset = processAuditCsvs({
    usageCsv: SAMPLE_USAGE_LOGS_CSV,
    rateCardCsv: SAMPLE_RATE_CARD_CSV,
    budgetsCsv: SAMPLE_BUDGETS_CSV,
  });

  const evalDataDept = evaluateAuditDataset(dataset, 1440, 'DEPT-DATA');
  assert.equal(evalDataDept.sessions.length, 2);
  assert.equal(evalDataDept.kpis.totalValidSpend, 234);
  assert.equal(evalDataDept.kpis.budgetOverrunCount, 0);
  assert.equal(evalDataDept.chargebacks.length, 1);
  assert.equal(evalDataDept.chargebacks[0].status, 'WITHIN_BUDGET');
  assert.equal(evalDataDept.chargebacks[0].variance, 66);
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
  assert.ok(csv.includes('SESSION,SES-1002,DEPT-ENG,t3.large,1440,0.15,216.00,0,0.00,,,NORMAL'));
  assert.ok(csv.includes('DEPARTMENT_TOTAL,ALL_SESSIONS,DEPT-DATA'));
  assert.ok(csv.includes('GRAND_TOTAL,8 valid,ALL'));

  // Formula injection check & numeric variance preservation
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+1+2'), "'+1+2");
  assert.equal(escapeCsvCell('-1+2'), "'-1+2");
  assert.equal(escapeCsvCell('-567.20'), '-567.20');
  assert.equal(escapeCsvCell(-42.5), '-42.5');
});
