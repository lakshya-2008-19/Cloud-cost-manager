import {
  DEFAULT_THRESHOLD_MINUTES,
  buildRemediationRunbook,
  evaluateAuditDataset,
  generateInvoicesCsv,
  processAuditCsvs,
  runWhatIfSimulation,
} from './auditEngine';
import { getSampleScenarioData } from './sampleData';
import type {
  AuditEvaluation,
  EvaluatedSession,
  ParsedAuditDataset,
  SampleScenarioId,
  SimulationParams,
  SimulationResult,
} from '../types/audit';
import type { AuthUser, FinOpsRole } from '../types/auth';

export { DEFAULT_THRESHOLD_MINUTES };

export interface AuditApiResponse {
  dataset: ParsedAuditDataset;
  evaluation: AuditEvaluation;
}

export interface AuthApiResponse {
  user: AuthUser;
  token: string;
}

export interface RemediationRunbookResponse {
  cliScript: string;
  jsonPlan: string;
}

export async function registerAccount(input: {
  identifier: string;
  password: string;
  displayName?: string;
  role?: FinOpsRole;
}): Promise<AuthApiResponse> {
  const response = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      payload?.error || 'Could not create account. Please check your details.'
    );
  }
  return payload as AuthApiResponse;
}

export async function loginWithCredentials(input: {
  identifier: string;
  password: string;
}): Promise<AuthApiResponse> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      payload?.error || 'Invalid Unique ID / email or password.'
    );
  }
  return payload as AuthApiResponse;
}

export async function logoutSession(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Session token is also cleared immediately from client memory
  }
}

export async function fetchSampleAuditData(
  thresholdMinutes: number,
  departmentFilter: string,
  scenarioId: SampleScenarioId = 'default'
): Promise<AuditApiResponse> {
  try {
    const params = new URLSearchParams({
      threshold: String(thresholdMinutes),
      department: departmentFilter,
      scenario: scenarioId,
    });
    const response = await fetch(`/api/audit/sample?${params.toString()}`);
    if (response.ok) {
      const payload = await response.json();
      if (payload?.dataset && payload?.evaluation) {
        return payload as AuditApiResponse;
      }
    }
  } catch {
    // Offline fallback if preview host is static-only
  }

  const scenarioData = getSampleScenarioData(scenarioId);
  const dataset = processAuditCsvs({
    ...scenarioData,
    scenarioId,
  });
  const evaluation = evaluateAuditDataset(
    dataset,
    thresholdMinutes || DEFAULT_THRESHOLD_MINUTES,
    departmentFilter || 'ALL'
  );
  return { dataset, evaluation };
}

export async function processCustomAuditCsvs(input: {
  usageCsv: string;
  rateCardCsv: string;
  budgetsCsv: string;
  datasetLabel?: string;
  thresholdMinutes: number;
  departmentFilter: string;
}): Promise<AuditApiResponse> {
  try {
    const response = await fetch('/api/audit/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(
          payload?.error || 'Failed to process uploaded CSV files.'
        );
      }
      return payload as AuditApiResponse;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('must include')) {
      throw err;
    }
    // Offline fallback if Python endpoint is unreachable
  }

  const dataset = processAuditCsvs({
    usageCsv: input.usageCsv,
    rateCardCsv: input.rateCardCsv,
    budgetsCsv: input.budgetsCsv,
    datasetLabel: input.datasetLabel,
  });
  const evaluation = evaluateAuditDataset(
    dataset,
    input.thresholdMinutes,
    input.departmentFilter
  );
  return { dataset, evaluation };
}

export async function evaluateAuditViaPython(
  dataset: ParsedAuditDataset,
  thresholdMinutes: number,
  departmentFilter: string,
  signal?: AbortSignal
): Promise<AuditEvaluation> {
  try {
    const response = await fetch('/api/audit/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset, thresholdMinutes, departmentFilter }),
      signal,
    });
    if (response.ok) {
      const payload = await response.json();
      if (payload?.evaluation) {
        return payload.evaluation as AuditEvaluation;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
  }
  return evaluateAuditDataset(dataset, thresholdMinutes, departmentFilter);
}

export async function simulateViaPython(
  dataset: ParsedAuditDataset,
  params: SimulationParams,
  signal?: AbortSignal
): Promise<SimulationResult> {
  try {
    const response = await fetch('/api/audit/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset, params }),
      signal,
    });
    if (response.ok) {
      const payload = await response.json();
      if (payload?.simulation) {
        return payload.simulation as SimulationResult;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
  }
  return runWhatIfSimulation(dataset, params);
}

export async function buildRemediationViaPython(
  targetAnomalies: EvaluatedSession[],
  thresholdMinutes: number,
  signal?: AbortSignal
): Promise<RemediationRunbookResponse> {
  try {
    const response = await fetch('/api/audit/remediation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetAnomalies, thresholdMinutes }),
      signal,
    });
    if (response.ok) {
      const payload = await response.json();
      if (
        typeof payload?.cliScript === 'string' &&
        typeof payload?.jsonPlan === 'string'
      ) {
        return payload as RemediationRunbookResponse;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
  }
  return buildRemediationRunbook(targetAnomalies, thresholdMinutes);
}

export async function fetchInvoicePreviewViaPython(
  evaluation: AuditEvaluation,
  signal?: AbortSignal
): Promise<string> {
  try {
    const response = await fetch('/api/audit/invoice-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ evaluation }),
      signal,
    });
    if (response.ok) {
      const payload = await response.json();
      if (typeof payload?.csv === 'string') {
        return payload.csv;
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
  }
  return generateInvoicesCsv(evaluation);
}

function triggerCsvBrowserDownload(csvText: string, filename: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

export async function downloadInvoicesCsv(input: {
  usageCsv: string;
  rateCardCsv: string;
  budgetsCsv: string;
  thresholdMinutes: number;
  departmentFilter: string;
}): Promise<string> {
  let csvText: string | null = null;

  try {
    const response = await fetch('/api/audit/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (response.ok) {
      const text = await response.text();
      if (text.includes('record_type,session_id')) {
        csvText = text;
      }
    }
  } catch {
    // Fallback below if network/proxy interrupts export route
  }

  if (!csvText) {
    const dataset = processAuditCsvs({
      usageCsv: input.usageCsv,
      rateCardCsv: input.rateCardCsv,
      budgetsCsv: input.budgetsCsv,
    });
    const evaluation = evaluateAuditDataset(
      dataset,
      input.thresholdMinutes,
      input.departmentFilter
    );
    csvText = generateInvoicesCsv(evaluation);
  }

  triggerCsvBrowserDownload(csvText, 'client_invoices.csv');
  return csvText;
}
