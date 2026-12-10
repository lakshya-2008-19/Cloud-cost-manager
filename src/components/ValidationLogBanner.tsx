import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { SkippedRow } from '../types/audit';

interface ValidationLogBannerProps {
  skippedRows: SkippedRow[];
  validCount: number;
  totalInputRows: number;
}

const REASON_LABELS: Record<SkippedRow['reasonCode'], string> = {
  DUPLICATE_SESSION_ID: 'Duplicate Session ID',
  INVALID_MINUTES: 'Malformed Numeric Value',
  NEGATIVE_OR_ZERO_MINUTES: 'Negative / Zero Runtime',
  UNKNOWN_SERVER_TYPE: 'Unknown Server Type',
  MISSING_REQUIRED_FIELD: 'Missing Field',
};

export function ValidationLogBanner({
  skippedRows,
  validCount,
  totalInputRows,
}: ValidationLogBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (skippedRows.length === 0) {
    return (
      <section
        aria-label="Data validation status"
        className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 text-sm text-emerald-900">
          <CheckCircle2
            className="w-4 h-4 text-emerald-700 shrink-0"
            aria-hidden="true"
          />
          <span className="font-semibold">Data Validation Passed</span>
          <span aria-hidden="true" className="text-emerald-400">
            ·
          </span>
          <span className="text-emerald-800">
            All <span className="font-mono tabular-nums">{validCount}</span>{' '}
            usage rows passed schema, uniqueness, and rate-card checks with zero
            skipped entries.
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Data Validation and Skipped Rows Log"
      className="bg-amber-50/80 border border-amber-200 rounded-xl overflow-hidden"
    >
      <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5">
          <AlertTriangle
            className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0"
            aria-hidden="true"
          />
          <div className="text-sm">
            <span className="font-semibold text-amber-950">
              Data Validation &amp; Skipped Rows Log
            </span>
            <span aria-hidden="true" className="mx-2 text-amber-400">
              ·
            </span>
            <span className="text-amber-900">
              Skipped{' '}
              <strong className="font-mono tabular-nums">
                {skippedRows.length}
              </strong>{' '}
              invalid{' '}
              {skippedRows.length === 1 ? 'row' : 'rows'} out of{' '}
              <span className="font-mono tabular-nums">{totalInputRows}</span>{' '}
              input usage records ({validCount} valid rows audited without
              interruption).
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          <span>
            {expanded
              ? 'Hide Skipped Rows'
              : `Inspect Skipped Rows (${skippedRows.length})`}
          </span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-amber-200 bg-white overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Row #</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Session ID</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Department</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Server Type</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Raw Value</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                <th className="py-2.5 px-4">Validation Finding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {skippedRows.map((row, idx) => (
                <tr
                  key={`${row.source}-${row.rowNumber}-${idx}`}
                  className="hover:bg-slate-50/80"
                >
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    Line {row.rowNumber}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                    {row.sessionId}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {row.clientId}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {row.serverType}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-red-700 whitespace-nowrap">
                    {row.rawMinutes}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-100 text-amber-900">
                      {REASON_LABELS[row.reasonCode]}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">
                    {row.reasonMessage}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
