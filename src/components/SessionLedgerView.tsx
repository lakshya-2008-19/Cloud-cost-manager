import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  formatCurrency,
  formatHours,
  formatMinutes,
  formatRate,
} from '../lib/formatters';
import type { EvaluatedSession, RateCardEntry } from '../types/audit';

interface SessionLedgerViewProps {
  sessions: EvaluatedSession[];
  rateCard: RateCardEntry[];
  thresholdMinutes: number;
}

export function SessionLedgerView({
  sessions,
  rateCard,
  thresholdMinutes,
}: SessionLedgerViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'NORMAL' | 'ANOMALY'>(
    'ALL'
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== 'ALL' && s.statusFlag !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.sessionId.toLowerCase().includes(q) ||
        s.clientId.toLowerCase().includes(q) ||
        s.serverType.toLowerCase().includes(q)
      );
    });
  }, [sessions, searchQuery, statusFilter]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Validated Session Ledger */}
      <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Validated Session Ledger
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All billable sessions evaluated at{' '}
              <span className="font-mono tabular-nums">{thresholdMinutes}m</span>{' '}
              threshold.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="ledger-search" className="sr-only">
                Search sessions by ID, department, or server tier
              </label>
              <input
                id="ledger-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search session or tier..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-48 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              />
            </div>

            <div
              role="group"
              aria-label="Filter sessions by status"
              className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md"
            >
              {(['ALL', 'NORMAL', 'ANOMALY'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  aria-pressed={statusFilter === status}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === status
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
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
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Session ID</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Department</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Server Tier</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Runtime
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Session Cost
                </th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 px-4 text-center text-xs text-slate-500"
                  >
                    No sessions match your current search and status filter.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr
                    key={s.sessionId}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {s.sessionId}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {s.clientId}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {s.serverType}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums text-slate-900">
                        {formatMinutes(s.minutesUsed)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatHours(s.minutesUsed)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrency(s.sessionCost)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {s.statusFlag === 'ANOMALY' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-red-100 text-red-800">
                          ANOMALY
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-100 text-emerald-800">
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

      {/* Active Rate Card Reference */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            Active Rate Card
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Validated compute tier pricing from{' '}
            <span className="font-mono">rate_card.csv</span>.
          </p>
        </div>

        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-2.5 px-4">Server Tier</th>
              <th className="py-2.5 px-4 text-right">Per Min</th>
              <th className="py-2.5 px-4 text-right">Per Hour</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {rateCard.map((tier) => (
              <tr key={tier.serverType}>
                <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                  {tier.serverType}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                  {formatRate(tier.ratePerMin)}
                </td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                  {formatCurrency(tier.hourlyRate)}/hr
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </aside>
    </div>
  );
}
