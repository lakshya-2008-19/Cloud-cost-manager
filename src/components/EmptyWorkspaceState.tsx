import { Database, FileSpreadsheet, Upload } from 'lucide-react';

interface EmptyWorkspaceStateProps {
  onLoadSample: () => void;
  onOpenUpload: () => void;
  isLoading: boolean;
}

export function EmptyWorkspaceState({
  onLoadSample,
  onOpenUpload,
  isLoading,
}: EmptyWorkspaceStateProps) {
  return (
    <section className="finops-card rounded-2xl p-8 sm:p-10 max-w-3xl mx-auto">
      <div className="w-11 h-11 rounded-xl bg-[#18181B] border border-[#27272A] flex items-center justify-center text-[#A3E635]">
        <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
      </div>

      <h1 className="mt-5 font-display text-2xl font-semibold text-[#FAFAFA] tracking-tight">
        Start a Cloud Cost &amp; Anomaly Audit
      </h1>
      <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed max-w-xl">
        Load the built-in enterprise audit dataset to inspect departmental
        chargebacks, skipped validation records, and vampire server spikes—or
        upload your own <span className="font-mono text-[#FAFAFA]">usage_logs.csv</span>,{' '}
        <span className="font-mono text-[#FAFAFA]">rate_card.csv</span>, and{' '}
        <span className="font-mono text-[#FAFAFA]">budgets.csv</span> files.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onLoadSample}
          disabled={isLoading}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Database className="w-4 h-4" aria-hidden="true" />
          <span>Load Sample Audit Data</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#18181B] text-[#FAFAFA] border border-[#27272A] hover:border-[#3F3F46] hover:bg-[#222226] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
          <span>Upload Custom CSVs</span>
        </button>
      </div>
    </section>
  );
}
