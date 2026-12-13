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
  const [expanded, setExpanded] = useState(true);

  if (skippedRows.length === 0) {
    return (
      <section
        aria-label="Data validation status"
        className="bg-[#052E16] border border-[#14532D] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 text-xs text-[#86EFAC]">
          <CheckCircle2
            className="w-4 h-4 text-[#22C55E] shrink-0"
            aria-hidden="true"
          />
          <span className="font-semibold text-[#FAFAFA]">Data Validation Passed</span>
          <span aria-hidden="true" className="text-[#22C55E]/50">
            ·
          </span>
          <span>
            All <span className="font-mono tabular-nums">{validCount}</span>{' '}
            usage rows passed schema, uniqueness, and rate-card checks.
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Data Validation and Skipped Rows Log"
      className="bg-[#09090B] border border-[#27272A] rounded-xl overflow-hidden"
    >
      <div className="px-4 py-3 bg-[#18181B] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <AlertTriangle
            className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="text-xs leading-relaxed">
            <span className="font-semibold text-[#FAFAFA]">
              Data Validation &amp; Skipped Rows Log
            </span>
            <p className="text-[#A1A1AA] mt-0.5">
              Skipped{' '}
              <strong className="font-mono tabular-nums text-[#F97316]">
                {skippedRows.length}
              </strong>{' '}
              invalid {skippedRows.length === 1 ? 'row' : 'rows'} out of{' '}
              <span className="font-mono tabular-nums text-[#FAFAFA]">
                {totalInputRows}
              </span>{' '}
              input usage records ({validCount} valid rows audited).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#121214] border border-[#27272A] text-[#FAFAFA] hover:border-[#3F3F46] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>
            {expanded ? 'Hide Log' : `Inspect (${skippedRows.length})`}
          </span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-[#27272A] bg-[#09090B] overflow-x-auto max-h-56 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] bg-[#121214] text-[11px] font-medium text-[#A1A1AA]">
                <th className="py-2 px-3 whitespace-nowrap">Row</th>
                <th className="py-2 px-3 whitespace-nowrap">Session</th>
                <th className="py-2 px-3 whitespace-nowrap">Tier / Raw</th>
                <th className="py-2 px-3">Finding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {skippedRows.map((row, idx) => (
                <tr
                  key={`${row.source}-${row.rowNumber}-${idx}`}
                  className="hover:bg-[#18181B]"
                >
                  <td className="py-2 px-3 font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
                    L{row.rowNumber}
                  </td>
                  <td className="py-2 px-3 font-mono text-[#FAFAFA] whitespace-nowrap">
                    {row.sessionId}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <div className="font-mono text-[#A1A1AA]">{row.serverType}</div>
                    <div className="font-mono text-[11px] text-[#EF4444]">
                      {row.rawMinutes}
                    </div>
                  </td>
                  <td className="py-2 px-3">
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#431407] text-[#F97316] border border-[#7C2D12]">
                      {REASON_LABELS[row.reasonCode]}
                    </span>
                    <div className="text-[11px] text-[#A1A1AA] mt-0.5 leading-snug">
                      {row.reasonMessage}
                    </div>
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
