import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
} from 'lucide-react';
import {
  SAMPLE_BUDGETS_CSV,
  SAMPLE_RATE_CARD_CSV,
  SAMPLE_USAGE_LOGS_CSV,
} from '../lib/sampleData';

interface CsvUploadPanelProps {
  currentCsvs: {
    usageCsv: string;
    rateCardCsv: string;
    budgetsCsv: string;
  } | null;
  onSubmitAudit: (payload: {
    usageCsv: string;
    rateCardCsv: string;
    budgetsCsv: string;
    datasetLabel: string;
  }) => Promise<void>;
  isSubmitting: boolean;
}

interface UploadSlotState {
  fileName: string | null;
  content: string;
}

function countDataRows(csv: string): number {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  return Math.max(0, lines.length - 1);
}

export function CsvUploadPanel({
  currentCsvs,
  onSubmitAudit,
  isSubmitting,
}: CsvUploadPanelProps) {
  const [usageSlot, setUsageSlot] = useState<UploadSlotState>({
    fileName: currentCsvs ? 'Active usage_logs.csv' : null,
    content: currentCsvs?.usageCsv ?? '',
  });
  const [rateSlot, setRateSlot] = useState<UploadSlotState>({
    fileName: currentCsvs ? 'Active rate_card.csv' : null,
    content: currentCsvs?.rateCardCsv ?? '',
  });
  const [budgetSlot, setBudgetSlot] = useState<UploadSlotState>({
    fileName: currentCsvs ? 'Active budgets.csv' : null,
    content: currentCsvs?.budgetsCsv ?? '',
  });
  const [auditName, setAuditName] = useState('Custom Uploaded Audit');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const readFileIntoSlot = (
    e: ChangeEvent<HTMLInputElement>,
    setter: (next: UploadSlotState) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setter({ fileName: file.name, content: text });
    };
    reader.onerror = () => {
      setErrorMsg(`Could not read ${file.name}. Ensure it is a valid UTF-8 CSV file.`);
    };
    reader.readAsText(file);
  };

  const handleLoadTemplateIntoAll = () => {
    setErrorMsg(null);
    setUsageSlot({
      fileName: 'sample_usage_logs.csv',
      content: SAMPLE_USAGE_LOGS_CSV,
    });
    setRateSlot({
      fileName: 'sample_rate_card.csv',
      content: SAMPLE_RATE_CARD_CSV,
    });
    setBudgetSlot({
      fileName: 'sample_budgets.csv',
      content: SAMPLE_BUDGETS_CSV,
    });
    setAuditName('Sample CSV Template Audit');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (
      !usageSlot.content.trim() ||
      !rateSlot.content.trim() ||
      !budgetSlot.content.trim()
    ) {
      setErrorMsg(
        'Please provide all three CSV files (usage_logs.csv, rate_card.csv, and budgets.csv) before running the audit.'
      );
      return;
    }

    try {
      await onSubmitAudit({
        usageCsv: usageSlot.content,
        rateCardCsv: rateSlot.content,
        budgetsCsv: budgetSlot.content,
        datasetLabel: auditName.trim() || 'Custom Uploaded Audit',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to process uploaded CSVs.'
      );
    }
  };

  const slots = [
    {
      id: 'usage-csv-input',
      title: 'usage_logs.csv',
      schema: 'session_id, client_id, server_type, minutes_used',
      templateUrl: '/api/audit/templates/usage_logs',
      slot: usageSlot,
      setter: setUsageSlot,
    },
    {
      id: 'rate-csv-input',
      title: 'rate_card.csv',
      schema: 'server_type, rate_per_min',
      templateUrl: '/api/audit/templates/rate_card',
      slot: rateSlot,
      setter: setRateSlot,
    },
    {
      id: 'budgets-csv-input',
      title: 'budgets.csv',
      schema: 'client_id, monthly_budget',
      templateUrl: '/api/audit/templates/budgets',
      slot: budgetSlot,
      setter: setBudgetSlot,
    },
  ];

  return (
    <section
      aria-label="Upload custom audit CSV files"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Upload Custom FinOps CSV Files
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Upload your own <span className="font-mono">usage_logs.csv</span>,{' '}
            <span className="font-mono">rate_card.csv</span>, and{' '}
            <span className="font-mono">budgets.csv</span> files—or edit raw CSV
            contents directly before running the fault-tolerant audit engine.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadTemplateIntoAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
          <span>Pre-fill with Sample CSVs</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="max-w-sm">
          <label
            htmlFor="audit-label-input"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Audit Label
          </label>
          <input
            id="audit-label-input"
            type="text"
            value={auditName}
            onChange={(e) => setAuditName(e.target.value)}
            maxLength={100}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {slots.map((item) => {
            const rowCount = countDataRows(item.slot.content);
            const hasContent = item.slot.content.trim().length > 0;
            return (
              <div
                key={item.id}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-slate-900">
                      {item.title}
                    </h3>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {item.schema}
                    </p>
                  </div>

                  <a
                    href={item.templateUrl}
                    download={item.title}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    <span>Template</span>
                  </a>
                </div>

                <div>
                  <label
                    htmlFor={item.id}
                    className="block w-full text-center px-3 py-2 text-xs font-medium rounded-lg border border-dashed border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-blue-50/30 transition-colors cursor-pointer"
                  >
                    Choose {item.title} file
                  </label>
                  <input
                    id={item.id}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => readFileIntoSlot(e, item.setter)}
                    className="sr-only"
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  {hasContent ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium truncate">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {item.slot.fileName ?? 'Custom CSV'}
                      </span>
                    </span>
                  ) : (
                    <span className="text-slate-400">No file selected</span>
                  )}
                  <span className="font-mono tabular-nums text-slate-500 shrink-0">
                    {rowCount} {rowCount === 1 ? 'row' : 'rows'}
                  </span>
                </div>

                <label htmlFor={`${item.id}-text`} className="sr-only">
                  Raw CSV content for {item.title}
                </label>
                <textarea
                  id={`${item.id}-text`}
                  rows={6}
                  value={item.slot.content}
                  onChange={(e) =>
                    item.setter({
                      fileName: item.slot.fileName ?? 'Edited inline',
                      content: e.target.value,
                    })
                  }
                  placeholder={`Paste or upload ${item.title}...`}
                  className="w-full p-2.5 text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded-lg resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                />
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-xs text-slate-500">
            Duplicate session IDs, malformed values, and unknown server tiers are
            safely skipped and logged.
          </p>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Run Fault-Tolerant Audit</span>
          </button>
        </div>
      </form>
    </section>
  );
}
