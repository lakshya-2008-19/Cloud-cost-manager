import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Copy,
  Download,
  FileCode2,
  ListChecks,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { fetchInvoicePreviewViaPython } from '../lib/api';
import { generateInvoicesCsv } from '../lib/auditEngine';
import {
  formatCurrency,
  formatHours,
  formatMinutes,
  formatRate,
} from '../lib/formatters';
import type {
  AuditEvaluation,
  RateCardEntry,
  SkippedRow,
} from '../types/audit';

interface SessionLedgerViewProps {
  evaluation: AuditEvaluation;
  rateCard: RateCardEntry[];
  skippedRows: SkippedRow[];
  totalInputRows: number;
  onExportInvoices: () => void;
}

type SortKey = 'cost' | 'runtime' | 'session';
type LedgerSubTab = 'sessions' | 'rates' | 'invoice';

export function SessionLedgerView({
  evaluation,
  rateCard,
  skippedRows,
  totalInputRows,
  onExportInvoices,
}: SessionLedgerViewProps) {
  const [subTab, setSubTab] = useState<LedgerSubTab>('sessions');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'NORMAL' | 'ANOMALY'>(
    'ALL'
  );
  const [sortBy, setSortBy] = useState<SortKey>('cost');
  const [copiedCsv, setCopiedCsv] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = evaluation.sessions.filter((s) => {
      if (statusFilter !== 'ALL' && s.statusFlag !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.sessionId.toLowerCase().includes(q) ||
        s.clientId.toLowerCase().includes(q) ||
        s.serverType.toLowerCase().includes(q) ||
        s.region.toLowerCase().includes(q) ||
        s.environment.toLowerCase().includes(q) ||
        s.owner.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'cost') return b.sessionCost - a.sessionCost;
      if (sortBy === 'runtime') return b.minutesUsed - a.minutesUsed;
      return a.sessionId.localeCompare(b.sessionId);
    });
  }, [evaluation.sessions, searchQuery, statusFilter, sortBy]);

  const [invoiceCsvPreview, setInvoiceCsvPreview] = useState<string>(() =>
    generateInvoicesCsv(evaluation)
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchInvoicePreviewViaPython(evaluation, controller.signal)
      .then((csv) => setInvoiceCsvPreview(csv))
      .catch(() => {
        // Ignore aborted requests
      });
    return () => controller.abort();
  }, [evaluation]);

  const validPassRatePct =
    totalInputRows > 0
      ? Math.round(
          ((totalInputRows - skippedRows.length) / totalInputRows) * 1000
        ) / 10
      : 100;

  const skipBreakdown = useMemo(() => {
    const counts = {
      duplicates: 0,
      malformed: 0,
      negative: 0,
      unknownTier: 0,
      missing: 0,
    };
    for (const r of skippedRows) {
      if (r.reasonCode === 'DUPLICATE_SESSION_ID') counts.duplicates += 1;
      else if (r.reasonCode === 'INVALID_MINUTES') counts.malformed += 1;
      else if (r.reasonCode === 'NEGATIVE_OR_ZERO_MINUTES') counts.negative += 1;
      else if (r.reasonCode === 'UNKNOWN_SERVER_TYPE') counts.unknownTier += 1;
      else counts.missing += 1;
    }
    return counts;
  }, [skippedRows]);

  const handleCopyCsv = async () => {
    try {
      await navigator.clipboard.writeText(invoiceCsvPreview);
      setCopiedCsv(true);
      window.setTimeout(() => setCopiedCsv(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5">
      {/* Sub-view Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div
          role="tablist"
          aria-label="Ledger slide sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#27272A]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'sessions'}
            onClick={() => setSubTab('sessions')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'sessions'
                ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Validated Sessions ({evaluation.sessions.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'rates'}
            onClick={() => setSubTab('rates')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'rates'
                ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rate Card &amp; Ingestion Quality</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'invoice'}
            onClick={() => setSubTab('invoice')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'invoice'
                ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>client_invoices.csv Preview</span>
          </button>
        </div>

        {subTab === 'sessions' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[#71717A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="ledger-search" className="sr-only">
                Search sessions by ID, department, region, or owner
              </label>
              <input
                id="ledger-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search session, region..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] text-[#FAFAFA] placeholder:text-[#52525B] rounded-lg w-44 focus-visible:outline-none focus-visible:border-[#FAFAFA]"
              />
            </div>

            <div className="inline-flex items-center gap-1">
              <ArrowUpDown
                className="w-3.5 h-3.5 text-[#71717A]"
                aria-hidden="true"
              />
              <label htmlFor="ledger-sort" className="sr-only">
                Sort sessions
              </label>
              <select
                id="ledger-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="px-2 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#FAFAFA] focus-visible:outline-none focus-visible:border-[#FAFAFA]"
              >
                <option value="cost">Highest Cost</option>
                <option value="runtime">Longest Runtime</option>
                <option value="session">Session ID</option>
              </select>
            </div>

            <div
              role="group"
              aria-label="Filter sessions by status"
              className="flex items-center gap-0.5 p-0.5 bg-[#09090B] rounded-lg border border-[#27272A]"
            >
              {(['ALL', 'NORMAL', 'ANOMALY'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  aria-pressed={statusFilter === status}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === status
                      ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {status === 'ALL'
                    ? 'All'
                    : status === 'NORMAL'
                      ? 'Normal'
                      : 'Anomaly'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Active Sub-View Panel */}
      {subTab === 'sessions' && (
        <section className="flex-1 min-h-0 finops-card rounded-xl overflow-hidden flex flex-col">
          <div className="overflow-auto flex-1 min-h-0">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-[#27272A] bg-[#09090B] text-xs font-medium text-[#A1A1AA]">
                  <th className="py-2.5 px-4 whitespace-nowrap">Session</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Department</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">
                    Tier &amp; Cloud Context
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    Runtime
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    Session Cost
                  </th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-xs sm:text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 px-4 text-center text-xs text-[#A1A1AA]"
                    >
                      No sessions match your current search and status filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr
                      key={s.sessionId}
                      className="hover:bg-[#18181B] transition-colors"
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#FAFAFA]">
                          {s.sessionId}
                        </div>
                        <div className="text-[11px] text-[#A1A1AA]">
                          {s.owner}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#A1A1AA] whitespace-nowrap">
                        {s.clientId}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono text-[#FAFAFA]">
                          {s.serverType}
                        </div>
                        <div className="text-[11px] text-[#A1A1AA]">
                          <span className="font-mono">{s.region}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{s.environment}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-[#FAFAFA]">
                          {formatMinutes(s.minutesUsed)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                          {formatHours(s.minutesUsed)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#FAFAFA] whitespace-nowrap">
                        {formatCurrency(s.sessionCost)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {s.statusFlag === 'ANOMALY' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#450A0A] text-[#EF4444] border border-[#7F1D1D]">
                            ANOMALY
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#052E16] text-[#22C55E] border border-[#14532D]">
                            NORMAL
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'rates' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-7 finops-card rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[#27272A] bg-[#0D0D0F]">
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Active Rate Card (rate_card.csv)
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Per-minute and per-hour compute pricing schedule applied to
                audited sessions.
              </p>
            </div>
            <div className="overflow-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#27272A] bg-[#09090B] text-xs font-medium text-[#A1A1AA]">
                    <th className="py-2.5 px-4">Server Tier</th>
                    <th className="py-2.5 px-4 text-right">Per Min</th>
                    <th className="py-2.5 px-4 text-right">Per Hour</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A] text-sm">
                  {rateCard.map((tier) => (
                    <tr
                      key={tier.serverType}
                      className="hover:bg-[#18181B] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#FAFAFA]">
                        {tier.serverType}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#FAFAFA]">
                        {formatRate(tier.ratePerMin)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#A1A1AA]">
                        {formatCurrency(tier.hourlyRate)}/hr
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="lg:col-span-5 finops-card rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#FAFAFA]">
                  Ingestion Quality Audit
                </h3>
                <span
                  className={`font-mono tabular-nums text-xs font-semibold ${
                    skippedRows.length === 0
                      ? 'text-[#22C55E]'
                      : 'text-[#F97316]'
                  }`}
                >
                  {validPassRatePct}% valid
                </span>
              </div>

              <div className="w-full h-2 bg-[#27272A] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    skippedRows.length === 0 ? 'bg-[#22C55E]' : 'bg-[#F97316]'
                  }`}
                  style={{ width: `${validPassRatePct}%` }}
                />
              </div>

              <dl className="grid grid-cols-2 gap-3 pt-1 text-xs">
                <div className="p-3 rounded-xl bg-[#09090B] border border-[#27272A]">
                  <dt className="text-[#A1A1AA]">Duplicate IDs</dt>
                  <dd className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#FAFAFA]">
                    {skipBreakdown.duplicates}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-[#09090B] border border-[#27272A]">
                  <dt className="text-[#A1A1AA]">Non-Numeric</dt>
                  <dd className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#FAFAFA]">
                    {skipBreakdown.malformed}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-[#09090B] border border-[#27272A]">
                  <dt className="text-[#A1A1AA]">Negative / Zero</dt>
                  <dd className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#FAFAFA]">
                    {skipBreakdown.negative}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-[#09090B] border border-[#27272A]">
                  <dt className="text-[#A1A1AA]">Unknown Tiers</dt>
                  <dd className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#FAFAFA]">
                    {skipBreakdown.unknownTier}
                  </dd>
                </div>
              </dl>
            </div>

            <p className="text-xs text-[#A1A1AA]">
              All malformed rows are quarantined automatically so billing totals
              remain accurate and deterministic.
            </p>
          </section>
        </div>
      )}

      {subTab === 'invoice' && (
        <section
          aria-label="Live itemized invoice CSV preview"
          className="flex-1 min-h-0 finops-card rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-4 py-3 border-b border-[#27272A] bg-[#0D0D0F] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                Live Invoice Deliverable (client_invoices.csv)
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                RFC-4180 itemized receipt for{' '}
                <span className="font-mono text-[#FAFAFA]">
                  {evaluation.departmentFilter}
                </span>{' '}
                at{' '}
                <span className="font-mono tabular-nums text-[#FAFAFA]">
                  {evaluation.thresholdMinutes}m
                </span>{' '}
                threshold.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCsv()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#27272A] bg-[#18181B] text-[#FAFAFA] hover:border-[#3F3F46] cursor-pointer whitespace-nowrap transition-colors"
              >
                {copiedCsv ? (
                  <>
                    <Check
                      className="w-3.5 h-3.5 text-[#22C55E]"
                      aria-hidden="true"
                    />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy CSV</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onExportInvoices}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] cursor-pointer whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download CSV</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto p-4 bg-[#09090B] text-[#E4E4E7]">
            <pre className="text-xs font-mono leading-relaxed">
              <code>{invoiceCsvPreview}</code>
            </pre>
          </div>
        </section>
      )}
    </div>
  );
}
