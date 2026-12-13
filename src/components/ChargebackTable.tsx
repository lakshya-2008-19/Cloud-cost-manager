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
    <div className="h-full finops-card finops-card-interactive rounded-xl overflow-hidden flex flex-col justify-between">
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="px-4 py-3 border-b border-[#27272A] bg-[#0D0D0F] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
              Departmental Chargeback Summary
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Monthly allocation, actual audited spend, and budget variance.
            </p>
          </div>
          {selectedDepartment !== 'ALL' && (
            <button
              type="button"
              onClick={() => onSelectDepartment('ALL')}
              className="text-xs font-medium text-[#FAFAFA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Show All Departments
            </button>
          )}
        </div>

        <div className="overflow-auto flex-1 min-h-0">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] font-medium text-[#A1A1AA]">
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
            <tbody className="divide-y divide-[#27272A] text-sm">
              {chargebacks.map((dept) => {
                const isOver = dept.status === 'OVER_BUDGET';
                const isSelected = selectedDepartment === dept.clientId;
                const barPct = Math.min(100, Math.max(0, dept.utilizationPct));

                return (
                  <tr
                    key={dept.clientId}
                    className={`transition-colors ${
                      isSelected ? 'bg-[#18181B]' : 'hover:bg-[#18181B]/70'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectDepartment(isSelected ? 'ALL' : dept.clientId)
                        }
                        className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] rounded"
                      >
                        <div className="font-mono font-semibold text-[#FAFAFA] group-hover:text-[#A3E635] transition-colors">
                          {dept.clientId}
                        </div>
                        <div className="text-xs text-[#A1A1AA]">
                          {dept.sessionCount}{' '}
                          {dept.sessionCount === 1 ? 'session' : 'sessions'}
                          {dept.anomalyCount > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-[#F97316] font-medium">
                                {dept.anomalyCount} spike
                                {dept.anomalyCount === 1 ? '' : 's'}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    </td>

                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
                      {formatCurrency(dept.monthlyBudget)}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums font-semibold text-[#FAFAFA]">
                        {formatCurrency(dept.actualSpend)}
                      </div>
                      <div className="mt-1 flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-[#27272A] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isOver ? 'bg-[#EF4444]' : 'bg-[#22C55E]'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                          {dept.utilizationPct.toFixed(0)}%
                        </span>
                      </div>
                    </td>

                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        isOver ? 'text-[#EF4444]' : 'text-[#22C55E]'
                      }`}
                    >
                      {dept.variance >= 0
                        ? `+${formatCurrency(dept.variance)}`
                        : formatCurrency(dept.variance)}
                      <div className="text-[11px] font-sans font-normal text-[#A1A1AA]">
                        {dept.variance >= 0 ? 'Remaining' : 'Over limit'}
                      </div>
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      {isOver ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#450A0A] text-[#EF4444] border border-[#7F1D1D]">
                          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Over Budget</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#052E16] text-[#22C55E] border border-[#14532D]">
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
        <div className="px-4 py-3 border-t border-[#27272A] bg-[#0D0D0F] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <span className="font-medium text-[#A1A1AA]">
            Scope Total ({chargebacks.length}{' '}
            {chargebacks.length === 1 ? 'department' : 'departments'})
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            <span className="text-[#A1A1AA]">
              Budget: <strong className="text-[#FAFAFA]">{formatCurrency(totalBudget)}</strong>
            </span>
            <span className="text-[#A1A1AA]">
              Spend: <strong className="text-[#FAFAFA]">{formatCurrency(totalSpend)}</strong>
            </span>
            <span className={totalOver ? 'text-[#EF4444] font-semibold' : 'text-[#22C55E] font-semibold'}>
              Net: {totalVariance >= 0 ? `+${formatCurrency(totalVariance)}` : formatCurrency(totalVariance)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
