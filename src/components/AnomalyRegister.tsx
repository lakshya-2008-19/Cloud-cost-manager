import { Check, CheckCircle2, Flame, ShieldAlert, Zap } from 'lucide-react';
import {
  formatCurrency,
  formatHours,
  formatMinutes,
  formatRate,
} from '../lib/formatters';
import type { EvaluatedSession } from '../types/audit';

interface AnomalyRegisterProps {
  anomalies: EvaluatedSession[];
  thresholdMinutes: number;
  departmentFilter: string;
  queuedShutdownIds: Set<string>;
  onToggleShutdownQueue: (sessionId: string) => void;
  compact?: boolean;
  onOpenFullRegister?: () => void;
}

function computeConfidenceScore(item: EvaluatedSession, threshold: number): number {
  const ratio = threshold > 0 ? item.minutesUsed / threshold : 2;
  if (ratio >= 2) return 98;
  if (ratio >= 1.5) return 94;
  if (ratio >= 1.25) return 91;
  return 87;
}

export function AnomalyRegister({
  anomalies,
  thresholdMinutes,
  departmentFilter,
  queuedShutdownIds,
  onToggleShutdownQueue,
  compact = false,
  onOpenFullRegister,
}: AnomalyRegisterProps) {
  const totalWaste = anomalies.reduce((sum, a) => sum + a.estimatedWaste, 0);
  const queuedSavings = anomalies
    .filter((a) => queuedShutdownIds.has(a.sessionId))
    .reduce((sum, a) => sum + a.estimatedWaste, 0);
  const queuedCount = anomalies.filter((a) =>
    queuedShutdownIds.has(a.sessionId)
  ).length;

  return (
    <section
      aria-label="Actionable optimization recommendations"
      className="finops-card finops-card-interactive rounded-xl overflow-hidden flex-1 min-h-0 flex flex-col"
    >
      <div className="px-4 py-3 border-b border-[#27272A] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#0D0D0F]">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
            {compact
              ? 'Actionable Recommendations'
              : 'Vampire Server Anomaly Register'}
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            {compact
              ? `Top idle resources exceeding ${thresholdMinutes}m cap.`
              : `Sessions exceeding the ${thresholdMinutes}m (${formatHours(thresholdMinutes)}) policy threshold${departmentFilter !== 'ALL' ? ` for ${departmentFilter}` : ''}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs shrink-0">
          {compact && onOpenFullRegister ? (
            <button
              type="button"
              onClick={onOpenFullRegister}
              className="text-xs font-medium text-[#FAFAFA] hover:text-[#A3E635] transition-colors cursor-pointer"
            >
              View all ({anomalies.length})
            </button>
          ) : (
            <>
              <span className="font-mono tabular-nums font-semibold text-[#FAFAFA]">
                {anomalies.length} flagged
              </span>
              <span aria-hidden="true" className="text-[#52525B]">
                ·
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#EF4444]">
                {formatCurrency(totalWaste)} waste
              </span>
              {queuedCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#52525B]">
                    ·
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#22C55E]">
                    {formatCurrency(queuedSavings)} optimized ({queuedCount})
                  </span>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {anomalies.length === 0 ? (
        <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
          <div className="w-10 h-10 rounded-full bg-[#052E16] border border-[#14532D] text-[#22C55E] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-[#FAFAFA]">
            Zero Active Waste Alerts
          </p>
          <p className="mt-1 text-xs text-[#A1A1AA] max-w-sm">
            All workloads ran within the{' '}
            <span className="font-mono tabular-nums text-[#FAFAFA]">
              {thresholdMinutes}m
            </span>{' '}
            threshold. Open Filters &amp; Policy to audit tighter caps.
          </p>
        </div>
      ) : compact ? (
        /* High-Scannability Compact Recommendations Table for Slide 1 */
        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] font-medium text-[#A1A1AA]">
                <th className="py-2 px-3.5 whitespace-nowrap">Resource</th>
                <th className="py-2 px-2 whitespace-nowrap">Service</th>
                <th className="py-2 px-2 text-right whitespace-nowrap">Waste</th>
                <th className="py-2 px-2 text-right whitespace-nowrap">Conf.</th>
                <th className="py-2 px-3.5 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {anomalies.map((item) => {
                const isQueued = queuedShutdownIds.has(item.sessionId);
                const confidence = computeConfidenceScore(item, thresholdMinutes);
                return (
                  <tr
                    key={item.sessionId}
                    className={`transition-colors ${
                      isQueued ? 'bg-[#052E16]/40' : 'hover:bg-[#18181B]'
                    }`}
                  >
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#FAFAFA]">
                        {item.sessionId}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA]">
                        {item.clientId} · {item.environment}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <div className="font-mono text-[#FAFAFA]">{item.serverType}</div>
                      <div className="text-[11px] font-mono text-[#A1A1AA]">
                        {formatMinutes(item.minutesUsed)}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#EF4444] whitespace-nowrap">
                      {formatCurrency(item.estimatedWaste)}
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <span className="inline-flex px-1.5 py-0.5 rounded bg-[#18181B] border border-[#27272A] text-[#FAFAFA] font-mono tabular-nums text-[11px] font-medium">
                        {confidence}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleShutdownQueue(item.sessionId)}
                        aria-pressed={isQueued}
                        aria-label={
                          isQueued
                            ? `Remove ${item.sessionId} from optimization queue`
                            : `Optimize ${item.sessionId}`
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          isQueued
                            ? 'bg-[#052E16] text-[#22C55E] border border-[#14532D]'
                            : 'bg-[#A3E635] text-[#09090B] hover:bg-[#BEF264]'
                        }`}
                      >
                        {isQueued ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Queued</span>
                          </>
                        ) : (
                          <>
                            <Zap className="w-3 h-3" aria-hidden="true" />
                            <span>Optimize</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Full Actionable Register Table for Slide 3 */
        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] font-medium text-[#A1A1AA]">
                <th className="py-2.5 px-3 whitespace-nowrap">Resource</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Dept</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Service Tier</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">
                  Runtime vs. Cap
                </th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                  Monthly Waste
                </th>
                <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                  Confidence
                </th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Severity</th>
                <th className="py-2.5 px-2.5">Recommendation</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs sm:text-[13px]">
              {anomalies.map((item) => {
                const isCritical = item.severity === 'CRITICAL';
                const isQueued = queuedShutdownIds.has(item.sessionId);
                const confidence = computeConfidenceScore(item, thresholdMinutes);
                const safePct =
                  item.minutesUsed > 0
                    ? Math.min(
                        100,
                        Math.round((thresholdMinutes / item.minutesUsed) * 100)
                      )
                    : 0;
                const excessPct = Math.max(0, 100 - safePct);

                return (
                  <tr
                    key={item.sessionId}
                    className={`transition-colors ${
                      isQueued ? 'bg-[#052E16]/40' : 'hover:bg-[#18181B]'
                    }`}
                  >
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#FAFAFA]">
                        {item.sessionId}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA]">
                        <span className="font-mono">{item.region}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{item.environment}</span>
                      </div>
                    </td>
                    <td className="py-3 px-2.5 font-mono text-[#A1A1AA] whitespace-nowrap">
                      {item.clientId}
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      <div className="font-mono font-medium text-[#FAFAFA]">
                        {item.serverType}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                        {formatRate(item.ratePerMin)}
                      </div>
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap min-w-[130px]">
                      <div className="flex items-baseline justify-between gap-1.5">
                        <span className="font-mono tabular-nums font-semibold text-[#FAFAFA] text-xs">
                          {formatMinutes(item.minutesUsed)}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums font-medium text-[#EF4444]">
                          +{item.excessMinutes.toLocaleString('en-US')}m
                        </span>
                      </div>
                      <div className="mt-1.5 w-full h-1.5 bg-[#27272A] rounded-full overflow-hidden flex">
                        <div
                          className="h-full bg-[#52525B]"
                          style={{ width: `${safePct}%` }}
                        />
                        <div
                          className={`h-full ${
                            isCritical ? 'bg-[#EF4444]' : 'bg-[#F97316]'
                          }`}
                          style={{ width: `${excessPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-2.5 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums font-semibold text-[#EF4444]">
                        {formatCurrency(item.estimatedWaste)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                        of {formatCurrency(item.sessionCost)}
                      </div>
                    </td>
                    <td className="py-3 px-2.5 text-right whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-medium bg-[#18181B] border border-[#27272A] text-[#FAFAFA]">
                        {confidence}%
                      </span>
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      {isCritical ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#450A0A] text-[#EF4444] border border-[#7F1D1D]">
                          <Flame className="w-3 h-3" aria-hidden="true" />
                          <span>CRITICAL</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#431407] text-[#F97316] border border-[#7C2D12]">
                          <ShieldAlert
                            className="w-3 h-3"
                            aria-hidden="true"
                          />
                          <span>ANOMALY</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-2.5 text-xs text-[#A1A1AA] max-w-[220px] leading-snug">
                      {item.recommendation}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleShutdownQueue(item.sessionId)}
                        aria-pressed={isQueued}
                        aria-label={
                          isQueued
                            ? `Remove ${item.sessionId} from shutdown queue`
                            : `Optimize ${item.sessionId}`
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] ${
                          isQueued
                            ? 'bg-[#052E16] text-[#22C55E] border border-[#14532D] hover:bg-[#073d1e]'
                            : 'bg-[#A3E635] text-[#09090B] hover:bg-[#BEF264]'
                        }`}
                      >
                        {isQueued ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Queued</span>
                          </>
                        ) : (
                          <>
                            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Optimize</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
