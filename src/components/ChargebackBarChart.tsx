import { useState } from 'react';
import { formatCurrency } from '../lib/formatters';
import type { DepartmentChargeback } from '../types/audit';

interface ChargebackBarChartProps {
  chargebacks: DepartmentChargeback[];
  selectedDepartment: string;
  onSelectDepartment: (dept: string) => void;
}

export function ChargebackBarChart({
  chargebacks,
  selectedDepartment,
  onSelectDepartment,
}: ChargebackBarChartProps) {
  const [hoveredDept, setHoveredDept] = useState<string | null>(null);

  if (chargebacks.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-center min-h-[280px] text-sm text-slate-500">
        No departmental chargeback records match the current filter.
      </div>
    );
  }

  const maxValue = Math.max(
    100,
    ...chargebacks.flatMap((c) => [c.monthlyBudget, c.actualSpend])
  );
  // Compute a clean rounded ceiling for Y axis ticks
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxValue)));
  const niceMax = Math.ceil((maxValue * 1.12) / (magnitude / 2)) * (magnitude / 2);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

  const chartWidth = 560;
  const chartHeight = 250;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 38;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;

  const groupWidth = plotWidth / chargebacks.length;
  const barWidth = Math.min(38, Math.max(18, groupWidth * 0.28));
  const barGap = 8;

  const activeItem =
    chargebacks.find((c) => c.clientId === hoveredDept) ?? chargebacks[0];

  return (
    <div className="h-full bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Spend vs. Monthly Budget
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Click a department group to isolate its sessions and anomalies.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block"
            />
            <span>Budget</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block"
            />
            <span>Within Cap</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-xs bg-red-600 inline-block"
            />
            <span>Over Budget</span>
          </span>
        </div>
      </div>

      {/* Live readout strip for hovered/focused department */}
      <div className="mt-3 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono font-semibold text-slate-900">
          {activeItem.clientId}
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-slate-600">
          <span>Budget: {formatCurrency(activeItem.monthlyBudget)}</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span
            className={
              activeItem.status === 'OVER_BUDGET'
                ? 'text-red-700 font-semibold'
                : 'text-emerald-700 font-semibold'
            }
          >
            Actual: {formatCurrency(activeItem.actualSpend)}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            {activeItem.variance >= 0
              ? `${formatCurrency(activeItem.variance)} left`
              : `${formatCurrency(Math.abs(activeItem.variance))} over`}
          </span>
        </div>
      </div>

      <div className="mt-3 w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-auto min-w-[340px]"
          role="img"
          aria-label="Grouped bar chart comparing monthly budget and actual cloud spend by department"
        >
          {/* Horizontal gridlines & Y-axis labels */}
          {ticks.map((tick) => {
            const y = padTop + plotHeight - (tick / niceMax) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  x2={chartWidth - padRight}
                  y1={y}
                  y2={y}
                  stroke={tick === 0 ? '#cbd5e1' : '#e2e8f0'}
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[11px] font-mono"
                >
                  ${tick.toLocaleString('en-US')}
                </text>
              </g>
            );
          })}

          {/* Grouped Bars */}
          {chargebacks.map((item, idx) => {
            const centerX = padLeft + groupWidth * idx + groupWidth / 2;
            const budgetHeight = Math.max(
              2,
              (item.monthlyBudget / niceMax) * plotHeight
            );
            const spendHeight = Math.max(
              2,
              (item.actualSpend / niceMax) * plotHeight
            );
            const budgetX = centerX - barWidth - barGap / 2;
            const spendX = centerX + barGap / 2;
            const budgetY = padTop + plotHeight - budgetHeight;
            const spendY = padTop + plotHeight - spendHeight;

            const isOver = item.status === 'OVER_BUDGET';
            const isSelected = selectedDepartment === item.clientId;
            const isHovered = hoveredDept === item.clientId;
            const spendColor = isOver ? '#dc2626' : '#16a34a';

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
                {/* Invisible interactive hit zone */}
                <rect
                  x={padLeft + groupWidth * idx + 4}
                  y={padTop}
                  width={Math.max(10, groupWidth - 8)}
                  height={plotHeight + 28}
                  fill={isHovered || isSelected ? '#f1f5f9' : 'transparent'}
                  rx={6}
                />

                {/* Budget bar */}
                <rect
                  x={budgetX}
                  y={budgetY}
                  width={barWidth}
                  height={budgetHeight}
                  fill="#cbd5e1"
                  rx={3}
                />

                {/* Actual Spend bar */}
                <rect
                  x={spendX}
                  y={spendY}
                  width={barWidth}
                  height={spendHeight}
                  fill={spendColor}
                  rx={3}
                />

                {/* Value label above spend bar */}
                <text
                  x={spendX + barWidth / 2}
                  y={Math.max(padTop + 10, spendY - 5)}
                  textAnchor="middle"
                  className={`text-[10px] font-mono font-semibold ${
                    isOver ? 'fill-red-700' : 'fill-emerald-700'
                  }`}
                >
                  ${Math.round(item.actualSpend)}
                </text>

                {/* X-axis department label */}
                <text
                  x={centerX}
                  y={chartHeight - 12}
                  textAnchor="middle"
                  className={`text-[11px] font-mono ${
                    isSelected
                      ? 'fill-blue-700 font-semibold'
                      : 'fill-slate-700 font-medium'
                  }`}
                >
                  {item.clientId}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
