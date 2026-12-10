import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../lib/formatters';
import type { DepartmentChargeback } from '../types/audit';

interface ChargebackTableProps {
  chargebacks: DepartmentChargeback[];
  selectedDepartment: string;
  onSelectDepartment: (dept: string) => void;
}

export function ChargebackTable({
  chargebacks,
  selectedDepartment,
  onSelectDepartment,
}: ChargebackTableProps) {
  const totalBudget = chargebacks.reduce((sum, d) => sum + d.monthlyBudget, 0);
  const totalSpend = chargebacks.reduce((sum, d) => sum + d.actualSpend, 0);
  const totalVariance = totalBudget - totalSpend;
  const totalOver = totalVariance < 0;

  return (
    <div className="h-full bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
      <div>
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Departmental Chargeback Summary
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Monthly allocation, actual audited spend, and budget variance.
            </p>
          </div>
          {selectedDepartment !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectDepartment('ALL')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Show All Departments
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Department</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Monthly Budget
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Actual Spend
                </th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">
                  Variance
                </th>
                <th className="py-2.5 px-4 whitespace-nowrap">Budget Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {chargebacks.map((dept) => {
                const isOver = dept.status === 'OVER_BUDGET';
                const isSelected = selectedDepartment === dept.clientId;
                const barPct = Math.min(100, Math.max(0, dept.utilizationPct));

                return (
                  <tr
                    key={dept.clientId}
                    className={`transition-colors ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectDepartment(isSelected ? 'ALL' : dept.clientId)
                        }
                        className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                      >
                        <div className="font-mono font-semibold text-slate-900 group-hover:text-blue-700">
                          {dept.clientId}
                        </div>
                        <div className="text-xs text-slate-500">
                          {dept.sessionCount}{' '}
                          {dept.sessionCount === 1 ? 'session' : 'sessions'}
                          {dept.anomalyCount > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-amber-700 font-medium">
                                {dept.anomalyCount} spike
                                {dept.anomalyCount === 1 ? '' : 's'}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    </td>

                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatCurrency(dept.monthlyBudget)}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(dept.actualSpend)}
                      </div>
                      <div className="mt-1 flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isOver ? 'bg-red-600' : 'bg-emerald-600'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {dept.utilizationPct.toFixed(0)}%
                        </span>
                      </div>
                    </td>

                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        isOver ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {dept.variance >= 0
                        ? `+${formatCurrency(dept.variance)}`
                        : formatCurrency(dept.variance)}
                      <div className="text-[11px] font-sans font-normal text-slate-500">
                        {dept.variance >= 0 ? 'Remaining' : 'Over limit'}
                      </div>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      {isOver ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-red-100 text-red-800">
                          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Over Budget</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Within Budget</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {chargebacks.length > 0 && (
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700">
            Scope Total ({chargebacks.length}{' '}
            {chargebacks.length === 1 ? 'department' : 'departments'})
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            <span className="text-slate-600">
              Budget: <strong className="text-slate-900">{formatCurrency(totalBudget)}</strong>
            </span>
            <span className="text-slate-600">
              Spend: <strong className="text-slate-900">{formatCurrency(totalSpend)}</strong>
            </span>
            <span className={totalOver ? 'text-red-700 font-semibold' : 'text-emerald-700 font-semibold'}>
              Net: {totalVariance >= 0 ? `+${formatCurrency(totalVariance)}` : formatCurrency(totalVariance)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
