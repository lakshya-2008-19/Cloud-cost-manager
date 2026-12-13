import { useMemo, useState } from 'react';
import { formatCurrency } from '../lib/formatters';
import type { DepartmentChargeback, EvaluatedSession } from '../types/audit';

interface ChargebackBarChartProps {
  chargebacks: DepartmentChargeback[];
  sessions: EvaluatedSession[];
  selectedDepartment: string;
  onSelectDepartment: (dept: string) => void;
}

export function ChargebackBarChart({
  chargebacks,
  sessions,
  selectedDepartment,
  onSelectDepartment,
}: ChargebackBarChartProps) {
  const [hoveredDept, setHoveredDept] = useState<string | null>(null);

  const tierBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    let grandTotal = 0;
    for (const s of sessions) {
      totals.set(s.serverType, (totals.get(s.serverType) ?? 0) + s.sessionCost);
      grandTotal += s.sessionCost;
    }
    return Array.from(totals.entries())
      .map(([serverType, cost]) => ({
        serverType,
        cost,
        sharePct: grandTotal > 0 ? Math.round((cost / grandTotal) * 100) : 0,
      }))
      .sort((a, b) => b.cost - a.cost);
  }, [sessions]);

  if (chargebacks.length === 0) {
    return (
      <div className="h-full finops-card rounded-xl p-6 flex items-center justify-center min-h-[280px] text-sm text-[#A1A1AA]">
        No departmental chargeback records match the current filter.
      </div>
    );
  }

  const maxValue = Math.max(
    100,
    ...chargebacks.flatMap((c) => [c.monthlyBudget, c.actualSpend])
  );
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxValue)));
  const niceMax = Math.ceil((maxValue * 1.15) / (magnitude / 2)) * (magnitude / 2);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

  const chartWidth = 540;
  const chartHeight = 220;
  const padLeft = 60;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 32;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;

  const groupWidth = plotWidth / chargebacks.length;
  const barWidth = Math.min(44, Math.max(22, groupWidth * 0.3));
  const barGap = 8;

  const activeItem =
    chargebacks.find((c) => c.clientId === hoveredDept) ?? chargebacks[0];

  const tierColors = [
    'bg-[#FAFAFA]',
    'bg-[#A3E635]',
    'bg-[#F97316]',
    'bg-[#52525B]',
  ];

  return (
    <div className="h-full finops-card finops-card-interactive rounded-xl p-4 flex flex-col justify-between gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
            Spend vs. Monthly Budget
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Click a department bar group to isolate its cost center.
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-[#3F3F46] inline-block"
            />
            <span>Budget</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-[#22C55E] inline-block"
            />
            <span>Within Cap</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-[#EF4444] inline-block"
            />
            <span>Over Budget</span>
          </span>
        </div>
      </div>

      {/* Live readout strip */}
      <div className="px-3.5 py-2 rounded-lg bg-[#09090B] border border-[#27272A] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-[#FAFAFA]">
            {activeItem.clientId}
          </span>
          <span className="font-mono tabular-nums text-[#A1A1AA]">
            {activeItem.utilizationPct.toFixed(0)}% used
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums text-[#A1A1AA]">
          <span>Budget {formatCurrency(activeItem.monthlyBudget)}</span>
          <span aria-hidden="true" className="text-[#52525B]">
            ·
          </span>
          <span
            className={
              activeItem.status === 'OVER_BUDGET'
                ? 'text-[#EF4444] font-semibold'
                : 'text-[#22C55E] font-semibold'
            }
          >
            Actual {formatCurrency(activeItem.actualSpend)}
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-auto min-w-[300px]"
          role="img"
          aria-label="Grouped bar chart comparing monthly budget and actual cloud spend by department"
        >
          {ticks.map((tick) => {
            const y = padTop + plotHeight - (tick / niceMax) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  x2={chartWidth - padRight}
                  y1={y}
                  y2={y}
                  stroke={tick === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#71717A] text-[10px] font-mono"
                >
                  ${tick.toLocaleString('en-US')}
                </text>
              </g>
            );
          })}

          {chargebacks.map((item, idx) => {
            const centerX = padLeft + groupWidth * idx + groupWidth / 2;
            const budgetHeight = Math.max(
              3,
              (item.monthlyBudget / niceMax) * plotHeight
            );
            const spendHeight = Math.max(
              3,
              (item.actualSpend / niceMax) * plotHeight
            );
            const budgetX = centerX - barWidth - barGap / 2;
            const spendX = centerX + barGap / 2;
            const budgetY = padTop + plotHeight - budgetHeight;
            const spendY = padTop + plotHeight - spendHeight;

            const isOver = item.status === 'OVER_BUDGET';
            const isSelected = selectedDepartment === item.clientId;
            const isHovered = hoveredDept === item.clientId;
            const spendColor = isOver ? '#EF4444' : '#22C55E';

            return (
              <g
                key={item.clientId}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredDept(item.clientId)}
                onMouseLeave={() => setHoveredDept(null)}
                onClick={() =>
                  onSelectDepartment(isSelected ? 'ALL' : item.clientId)
                }
              >
                <rect
                  x={padLeft + groupWidth * idx + 6}
                  y={padTop - 4}
                  width={Math.max(12, groupWidth - 12)}
                  height={plotHeight + 30}
                  fill={
                    isHovered || isSelected
                      ? 'rgba(255,255,255,0.04)'
                      : 'transparent'
                  }
                  rx={6}
                />

                <rect
                  x={budgetX}
                  y={budgetY}
                  width={barWidth}
                  height={budgetHeight}
                  fill="#3F3F46"
                  rx={3}
                />

                <rect
                  x={spendX}
                  y={spendY}
                  width={barWidth}
                  height={spendHeight}
                  fill={spendColor}
                  rx={3}
                />

                {isOver && (
                  <line
                    x1={spendX - 2}
                    x2={spendX + barWidth + 2}
                    y1={budgetY}
                    y2={budgetY}
                    stroke="#FAFAFA"
                    strokeWidth={1.5}
                    strokeDasharray="2 2"
                  />
                )}

                <text
                  x={budgetX + barWidth / 2}
                  y={Math.max(padTop + 9, budgetY - 5)}
                  textAnchor="middle"
                  className="text-[10px] font-mono fill-[#A1A1AA]"
                >
                  ${Math.round(item.monthlyBudget)}
                </text>

                <text
                  x={spendX + barWidth / 2}
                  y={Math.max(padTop + 9, spendY - 5)}
                  textAnchor="middle"
                  className={`text-[10px] font-mono font-semibold ${
                    isOver ? 'fill-[#EF4444]' : 'fill-[#22C55E]'
                  }`}
                >
                  ${Math.round(item.actualSpend)}
                </text>

                <text
                  x={centerX}
                  y={chartHeight - 8}
                  textAnchor="middle"
                  className={`text-[11px] font-mono ${
                    isSelected
                      ? 'fill-[#A3E635] font-semibold'
                      : 'fill-[#FAFAFA] font-medium'
                  }`}
                >
                  {item.clientId}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compute Tier Cost Mix */}
      {tierBreakdown.length > 0 && (
        <div className="pt-2.5 border-t border-[#27272A] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#FAFAFA]">
              Spend Mix by Instance Tier
            </span>
            <span className="text-[#A1A1AA] font-mono tabular-nums">
              {tierBreakdown.length} active tiers
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#27272A] overflow-hidden flex">
            {tierBreakdown.map((tier, idx) => (
              <div
                key={tier.serverType}
                className={`${tierColors[idx % tierColors.length]} h-full`}
                style={{ width: `${Math.max(2, tier.sharePct)}%` }}
                title={`${tier.serverType}: ${formatCurrency(tier.cost)} (${tier.sharePct}%)`}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A1A1AA] font-mono tabular-nums">
            {tierBreakdown.map((tier, idx) => (
              <span key={tier.serverType} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-xs ${tierColors[idx % tierColors.length]}`}
                />
                <span className="text-[#FAFAFA] font-medium">{tier.serverType}</span>
                <span>
                  {formatCurrency(tier.cost)} ({tier.sharePct}%)
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
