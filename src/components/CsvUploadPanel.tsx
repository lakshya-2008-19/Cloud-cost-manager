import {
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  UploadCloud,
  X,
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
  const [draggingSlotId, setDraggingSlotId] = useState<string | null>(null);
  const [auditName, setAuditName] = useState('Custom Uploaded Audit');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFileObject = (
    file: File,
    setter: (next: UploadSlotState) => void
  ) => {
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setter({ fileName: file.name, content: text });
    };
    reader.onerror = () => {
      setErrorMsg(
        `Could not read ${file.name}. Ensure it is a valid UTF-8 CSV file.`
      );
    };
    reader.readAsText(file);
  };

  const readFileIntoSlot = (
    e: ChangeEvent<HTMLInputElement>,
    setter: (next: UploadSlotState) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadFileObject(file, setter);
    e.target.value = '';
  };

  const handleDropIntoSlot = (
    e: DragEvent<HTMLLabelElement>,
    setter: (next: UploadSlotState) => void
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingSlotId(null);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    loadFileObject(file, setter);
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
      sampleText: SAMPLE_USAGE_LOGS_CSV,
      slot: usageSlot,
      setter: setUsageSlot,
    },
    {
      id: 'rate-csv-input',
      title: 'rate_card.csv',
      schema: 'server_type, rate_per_min',
      templateUrl: '/api/audit/templates/rate_card',
      sampleText: SAMPLE_RATE_CARD_CSV,
      slot: rateSlot,
      setter: setRateSlot,
    },
    {
      id: 'budgets-csv-input',
      title: 'budgets.csv',
      schema: 'client_id, monthly_budget',
      templateUrl: '/api/audit/templates/budgets',
      sampleText: SAMPLE_BUDGETS_CSV,
      slot: budgetSlot,
      setter: setBudgetSlot,
    },
  ];

  return (
    <section
      aria-label="Upload custom audit CSV files"
      className="flex-1 min-h-0 flex flex-col gap-3.5 overflow-y-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#27272A] shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="audit-label-input" className="sr-only">
              Audit Cycle Name
            </label>
            <input
              id="audit-label-input"
              type="text"
              value={auditName}
              onChange={(e) => setAuditName(e.target.value)}
              maxLength={100}
              placeholder="Audit Cycle Name"
              className="px-3 py-1.5 text-sm font-medium bg-[#09090B] border border-[#27272A] text-[#FAFAFA] placeholder:text-[#52525B] rounded-lg w-60 focus-visible:outline-none focus-visible:border-[#FAFAFA]"
            />
          </div>
          <span className="text-xs text-[#A1A1AA] hidden sm:inline">
            Upload or edit{' '}
            <span className="font-mono text-[#FAFAFA]">usage_logs.csv</span>,{' '}
            <span className="font-mono text-[#FAFAFA]">rate_card.csv</span>, and{' '}
            <span className="font-mono text-[#FAFAFA]">budgets.csv</span>
          </span>
        </div>

        <button
          type="button"
          onClick={handleLoadTemplateIntoAll}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#18181B] border border-[#27272A] text-[#FAFAFA] hover:border-[#3F3F46] hover:bg-[#222226] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#A3E635]" aria-hidden="true" />
          <span>Pre-fill with Sample CSVs</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-[#450A0A] border border-[#7F1D1D] text-xs text-[#FCA5A5] flex items-start gap-2 shrink-0"
        >
          <AlertCircle
            className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 flex flex-col justify-between gap-3.5"
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 flex-1 min-h-0">
          {slots.map((item) => {
            const rowCount = countDataRows(item.slot.content);
            const hasContent = item.slot.content.trim().length > 0;
            const isDragging = draggingSlotId === item.id;

            return (
              <div
                key={item.id}
                className="finops-card rounded-xl p-3.5 flex flex-col gap-2.5 min-h-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-[#FAFAFA]">
                      {item.title}
                    </h3>
                    <p className="text-[11px] font-mono text-[#A1A1AA] mt-0.5">
                      {item.schema}
                    </p>
                  </div>

                  <a
                    href={item.templateUrl}
                    download={item.title}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#FAFAFA] hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    <span>Template</span>
                  </a>
                </div>

                <div>
                  <label
                    htmlFor={item.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDraggingSlotId(item.id);
                    }}
                    onDragLeave={() => setDraggingSlotId(null)}
                    onDrop={(e) => handleDropIntoSlot(e, item.setter)}
                    className={`flex flex-col items-center justify-center gap-1 w-full px-3 py-3.5 text-xs font-medium rounded-lg border border-dashed transition-colors cursor-pointer ${
                      isDragging
                        ? 'border-[#A3E635] bg-[#18181B] text-[#A3E635]'
                        : 'border-[#3F3F46] bg-[#09090B] text-[#A1A1AA] hover:border-[#71717A] hover:text-[#FAFAFA]'
                    }`}
                  >
                    <UploadCloud
                      className={`w-4 h-4 ${isDragging ? 'text-[#A3E635]' : 'text-[#71717A]'}`}
                      aria-hidden="true"
                    />
                    <span>Drop or browse {item.title}</span>
                  </label>
                  <input
                    id={item.id}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => readFileIntoSlot(e, item.setter)}
                    className="sr-only"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  {hasContent ? (
                    <span className="inline-flex items-center gap-1.5 text-[#22C55E] font-medium truncate">
                      <CheckCircle2
                        className="w-3.5 h-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {item.slot.fileName ?? 'Custom CSV'}
                      </span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        item.setter({
                          fileName: `default_${item.title}`,
                          content: item.sampleText,
                        })
                      }
                      className="text-[#FAFAFA] hover:text-[#A3E635] font-medium cursor-pointer"
                    >
                      Use default {item.title}
                    </button>
                  )}

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-[#A1A1AA]">
                      {rowCount} {rowCount === 1 ? 'row' : 'rows'}
                    </span>
                    {hasContent && (
                      <button
                        type="button"
                        onClick={() =>
                          item.setter({ fileName: null, content: '' })
                        }
                        aria-label={`Clear ${item.title}`}
                        className="text-[#71717A] hover:text-[#FAFAFA] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <label htmlFor={`${item.id}-text`} className="sr-only">
                  Raw CSV content for {item.title}
                </label>
                <textarea
                  id={`${item.id}-text`}
                  rows={5}
                  value={item.slot.content}
                  onChange={(e) =>
                    item.setter({
                      fileName: item.slot.fileName ?? 'Edited inline',
                      content: e.target.value,
                    })
                  }
                  placeholder={`Paste or upload ${item.title}...`}
                  className="w-full flex-1 min-h-[110px] p-2.5 text-xs font-mono text-[#E4E4E7] placeholder:text-[#52525B] bg-[#09090B] border border-[#27272A] rounded-lg resize-none focus-visible:outline-none focus-visible:border-[#FAFAFA]"
                />
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-xs text-[#A1A1AA]">
            Duplicate session IDs, malformed values, and unknown server tiers
            are safely skipped and logged.
          </p>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA]"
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
