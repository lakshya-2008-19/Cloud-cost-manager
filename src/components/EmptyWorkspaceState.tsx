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
    <section className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 max-w-3xl mx-auto mt-6">
      <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700">
        <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
      </div>

      <h1 className="mt-5 font-display text-2xl font-bold text-slate-900 tracking-tight">
        Start a Cloud Cost &amp; Anomaly Audit
      </h1>
      <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
        Load the built-in enterprise audit dataset to inspect departmental
        chargebacks, skipped validation records, and vampire server spikes—or
        upload your own <span className="font-mono text-slate-800">usage_logs.csv</span>,{' '}
        <span className="font-mono text-slate-800">rate_card.csv</span>, and{' '}
        <span className="font-mono text-slate-800">budgets.csv</span> files.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onLoadSample}
          disabled={isLoading}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Database className="w-4 h-4" aria-hidden="true" />
          <span>Load Sample Audit Data</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span>Upload Custom CSVs</span>
        </button>
      </div>

      <div className="mt-8 pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-5 text-xs text-slate-600">
        <div>
          <p className="font-semibold text-slate-900">Fault-Tolerant Ingestion</p>
          <p className="mt-1 leading-relaxed">
            Automatically isolates duplicate sessions, non-numeric runtimes, and
            unknown server types into an auditable skipped-rows log.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900">Dynamic Thresholding</p>
          <p className="mt-1 leading-relaxed">
            Adjust the runtime threshold slider from 60 to 3,600 minutes to
            recalculate vampire waste and shutdown policies live.
          </p>
        </div>
        <div>
          <p className="font-semibold text-slate-900">Itemized CSV Billing</p>
          <p className="mt-1 leading-relaxed">
            Download formatted <span className="font-mono">client_invoices.csv</span>{' '}
            receipts with session costs, department totals, and anomaly flags.
          </p>
        </div>
      </div>
    </section>
  );
}
