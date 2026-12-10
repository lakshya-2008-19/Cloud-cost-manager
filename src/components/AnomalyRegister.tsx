import { CheckCircle2, Flame, ShieldAlert } from 'lucide-react';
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
}

export function AnomalyRegister({
  anomalies,
  thresholdMinutes,
  departmentFilter,
}: AnomalyRegisterProps) {
  const totalWaste = anomalies.reduce((sum, a) => sum + a.estimatedWaste, 0);

  return (
    <section
      aria-label="Vampire server anomaly register"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Vampire Server Anomaly Register
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sessions exceeding the{' '}
            <span className="font-mono tabular-nums font-medium text-slate-700">
              {thresholdMinutes}m ({formatHours(thresholdMinutes)})
            </span>{' '}
            runtime policy threshold
            {departmentFilter !== 'ALL' ? ` for ${departmentFilter}` : ''}.
          </p>
        </div>

        <div className="text-xs text-slate-600 flex items-center gap-2 shrink-0">
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {anomalies.length} flagged
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-mono tabular-nums font-semibold text-amber-700">
            {formatCurrency(totalWaste)} estimated waste
          </span>
        </div>
      </div>

      {anomalies.length === 0 ? (
        <div className="p-8 text-center">
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">
            No Vampire Server Anomalies Detected
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            All active sessions in this view ran within the{' '}
            <span className="font-mono tabular-nums">{thresholdMinutes}</span>{' '}
            minute threshold. Lower the threshold slider to audit shorter
            long-running workloads.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Session</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Department</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Instance Tier</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Runtime &amp; Excess
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Session Cost
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Est. Wasted Cost
                </th>
                <th className="py-2.5 px-4 whitespace-nowrap">Severity</th>
                <th className="py-2.5 px-4">Shutdown Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {anomalies.map((item) => {
                const isCritical = item.severity === 'CRITICAL';
                return (
                  <tr
                    key={item.sessionId}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {item.sessionId}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {item.clientId}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-slate-900">
                        {item.serverType}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {formatRate(item.ratePerMin)}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatMinutes(item.minutesUsed)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-amber-700">
                        +{item.excessMinutes.toLocaleString('en-US')}m over cap
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatCurrency(item.sessionCost)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-red-700 whitespace-nowrap">
                      {formatCurrency(item.estimatedWaste)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {isCritical ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-red-100 text-red-800">
                          <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>CRITICAL</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-100 text-amber-900">
                          <ShieldAlert
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          <span>ANOMALY</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 max-w-xs leading-relaxed">
                      {item.recommendation}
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
