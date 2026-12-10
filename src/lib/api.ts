import type { AuditEvaluation, ParsedAuditDataset } from '../types/audit';

export interface AuditApiResponse {
  dataset: ParsedAuditDataset;
  evaluation: AuditEvaluation;
}

export async function fetchSampleAuditData(
  thresholdMinutes: number,
  departmentFilter: string
): Promise<AuditApiResponse> {
  const params = new URLSearchParams({
    threshold: String(thresholdMinutes),
    department: departmentFilter,
  });
  const response = await fetch(`/api/audit/sample?${params.toString()}`);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.error || 'Failed to load sample audit data.');
  }
  return payload as AuditApiResponse;
}

export async function processCustomAuditCsvs(input: {
  usageCsv: string;
  rateCardCsv: string;
  budgetsCsv: string;
  datasetLabel?: string;
  thresholdMinutes: number;
  departmentFilter: string;
}): Promise<AuditApiResponse> {
  const response = await fetch('/api/audit/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.error || 'Failed to process uploaded CSV files.');
  }
  return payload as AuditApiResponse;
}

export async function downloadInvoicesCsv(input: {
  usageCsv: string;
  rateCardCsv: string;
  budgetsCsv: string;
  thresholdMinutes: number;
  departmentFilter: string;
}): Promise<void> {
  const response = await fetch('/api/audit/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    let errorMsg = 'Failed to export itemized invoices CSV.';
    try {
      const errBody = await response.json();
      if (errBody?.error) errorMsg = errBody.error;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(errorMsg);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = 'client_invoices.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}
