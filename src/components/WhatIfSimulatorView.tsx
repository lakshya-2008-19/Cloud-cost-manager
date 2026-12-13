import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  Sliders,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { simulateViaPython } from '../lib/api';
import { runWhatIfSimulation } from '../lib/auditEngine';
import { formatCurrency, formatHours } from '../lib/formatters';
import type {
  ParsedAuditDataset,
  SimulationParams,
  SimulationResult,
} from '../types/audit';

interface WhatIfSimulatorViewProps {
  dataset: ParsedAuditDataset;
  defaultThreshold: number;
}

export function WhatIfSimulatorView({
  dataset,
  defaultThreshold,
}: WhatIfSimulatorViewProps) {
  const [params, setParams] = useState<SimulationParams>({
    enforceAutoStopCap: true,
    autoStopMinutes: defaultThreshold,
    rightSizeHeavyTiers: false,
    savingsPlanDiscountPct: 20,
  });

  const [sim, setSim] = useState<SimulationResult>(() =>
    runWhatIfSimulation(dataset, params)
  );

  useEffect(() => {
    const controller = new AbortController();
    void simulateViaPython(dataset, params, controller.signal)
      .then((result) => setSim(result))
      .catch(() => {
        // Ignore aborted in-flight requests
      });
    return () => controller.abort();
  }, [dataset, params]);

  const applyPreset = (
    preset: 'conservative' | 'balanced' | 'aggressive' | 'baseline'
  ) => {
    if (preset === 'baseline') {
      setParams({
        enforceAutoStopCap: false,
        autoStopMinutes: 1440,
        rightSizeHeavyTiers: false,
        savingsPlanDiscountPct: 0,
      });
    } else if (preset === 'conservative') {
      setParams({
        enforceAutoStopCap: true,
        autoStopMinutes: 1440,
        rightSizeHeavyTiers: false,
        savingsPlanDiscountPct: 10,
      });
    } else if (preset === 'balanced') {
      setParams({
        enforceAutoStopCap: true,
        autoStopMinutes: 1440,
        rightSizeHeavyTiers: true,
        savingsPlanDiscountPct: 22,
      });
    } else {
      setParams({
        enforceAutoStopCap: true,
        autoStopMinutes: 960,
        rightSizeHeavyTiers: true,
        savingsPlanDiscountPct: 36,
      });
    }
  };

  // Compact SVG 12-Month Cumulative Forecast dimensions
  const chartW = 560;
  const chartH = 165;
  const padL = 62;
  const padR = 16;
  const padT = 14;
  const padB = 24;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxY = Math.max(
    1000,
    sim.twelveMonthForecast[11]?.cumulativeBaseline ?? 1000
  );
  const niceMaxY = Math.ceil((maxY * 1.1) / 1000) * 1000;
  const yTicks = [0, 0.5, 1].map((t) => Math.round(niceMaxY * t));

  const xAt = (idx: number) =>
    padL + (idx / Math.max(1, sim.twelveMonthForecast.length - 1)) * plotW;
  const yAt = (val: number) => padT + plotH - (val / niceMaxY) * plotH;

  const baselineLine = sim.twelveMonthForecast
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.cumulativeBaseline).toFixed(1)}`
    )
    .join(' ');
  const projectedLine = sim.twelveMonthForecast
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.cumulativeProjected).toFixed(1)}`
    )
    .join(' ');
  const savingsArea =
    `${baselineLine} ` +
    [...sim.twelveMonthForecast]
      .reverse()
      .map(
        (p, revIdx) =>
          `L ${xAt(sim.twelveMonthForecast.length - 1 - revIdx).toFixed(1)} ${yAt(p.cumulativeProjected).toFixed(1)}`
      )
      .join(' ') +
    ' Z';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5">
      {/* Compact 4-Metric Projection Strip */}
      <section
        aria-label="Projected optimization outcomes"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0"
      >
        <div className="finops-card finops-card-interactive rounded-xl px-4 py-3">
          <span className="text-[11px] font-medium text-[#A1A1AA]">
            Projected Monthly Spend
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-xl font-semibold text-[#FAFAFA]">
              {formatCurrency(sim.projectedMonthlySpend)}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#71717A] line-through">
              {formatCurrency(sim.baselineMonthlySpend)}
            </span>
          </div>
        </div>

        <div className="finops-card finops-card-interactive rounded-xl px-4 py-3">
          <span className="text-[11px] font-medium text-[#A1A1AA]">
            Monthly Savings Recovered
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-xl font-semibold text-[#22C55E]">
              {formatCurrency(sim.monthlySavings)}
            </span>
            <span className="text-[11px] font-mono tabular-nums font-medium text-[#22C55E]">
              -{sim.savingsPct.toFixed(1)}%
            </span>
          </div>
        </div>

        <div className="finops-card finops-card-interactive rounded-xl px-4 py-3">
          <span className="text-[11px] font-medium text-[#A1A1AA]">
            12-Month Annualized Impact
          </span>
          <div className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#A3E635]">
            {formatCurrency(sim.annualizedSavings)}
          </div>
        </div>

        <div className="finops-card finops-card-interactive rounded-xl px-4 py-3">
          <span className="text-[11px] font-medium text-[#A1A1AA]">
            Budget Overruns Remaining
          </span>
          <div className="mt-1 flex items-center gap-2 font-mono tabular-nums text-xl font-semibold">
            <span className="text-[#71717A] line-through text-base">
              {sim.baselineOverrunCount}
            </span>
            <ArrowRight
              className="w-3.5 h-3.5 text-[#71717A]"
              aria-hidden="true"
            />
            <span
              className={
                sim.projectedOverrunCount === 0
                  ? 'text-[#22C55E]'
                  : 'text-[#EF4444]'
              }
            >
              {sim.projectedOverrunCount}
            </span>
            {sim.rescuedDepartments.length > 0 && (
              <span className="text-[11px] font-sans font-medium text-[#22C55E] truncate">
                ({sim.rescuedDepartments.length} rescued)
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Main 12-Col Viewport-Fitted Simulator Body */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Optimization Policy Levers */}
        <section
          aria-label="FinOps optimization policy levers"
          className="lg:col-span-5 finops-card rounded-xl p-4 flex flex-col justify-between gap-3 overflow-y-auto"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#27272A]">
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
                <span>What-If Policy Levers</span>
              </h2>
              <button
                type="button"
                onClick={() => applyPreset('baseline')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Baseline</span>
              </button>
            </div>

            {/* Strategy Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('conservative')}
                className="px-2.5 py-1 text-xs font-medium rounded-lg border border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#3F3F46] transition-colors cursor-pointer"
              >
                Conservative
              </button>
              <button
                type="button"
                onClick={() => applyPreset('balanced')}
                className="px-2.5 py-1 text-xs font-medium rounded-lg border border-[#3F3F46] bg-[#18181B] text-[#FAFAFA] hover:bg-[#27272A] transition-colors cursor-pointer"
              >
                Balanced FinOps
              </button>
              <button
                type="button"
                onClick={() => applyPreset('aggressive')}
                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-[#14532D] bg-[#052E16] text-[#22C55E] hover:bg-[#073d1e] transition-colors cursor-pointer"
              >
                Aggressive Savings
              </button>
            </div>

            {/* Lever 1: Auto-Stop Cap */}
            <div className="p-3.5 rounded-xl border border-[#27272A] bg-[#09090B] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sim-autostop-toggle"
                  className="text-xs font-medium text-[#FAFAFA] cursor-pointer"
                >
                  1. Enforce Auto-Stop Runtime Cap
                </label>
                <input
                  id="sim-autostop-toggle"
                  type="checkbox"
                  checked={params.enforceAutoStopCap}
                  onChange={(e) =>
                    setParams((p) => ({
                      ...p,
                      enforceAutoStopCap: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-[#A3E635] cursor-pointer"
                />
              </div>

              {params.enforceAutoStopCap && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                    <span className="text-[#A1A1AA]">
                      Cap: {params.autoStopMinutes}m (
                      {formatHours(params.autoStopMinutes)})
                    </span>
                    <span className="text-[#22C55E] font-semibold">
                      +{formatCurrency(sim.autoStopSavings)}/mo
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Simulated Auto-Stop Runtime Cap"
                    min={480}
                    max={2160}
                    step={120}
                    value={params.autoStopMinutes}
                    onChange={(e) =>
                      setParams((p) => ({
                        ...p,
                        autoStopMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full h-1.5 bg-[#27272A] rounded-lg accent-[#A3E635] cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Lever 2: Right-Sizing Heavy Tiers */}
            <div className="p-3.5 rounded-xl border border-[#27272A] bg-[#09090B] flex items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="sim-rightsize-toggle"
                  className="text-xs font-medium text-[#FAFAFA] cursor-pointer"
                >
                  2. Right-Size Heavy Compute Tiers
                </label>
                <div className="text-[11px] text-[#A1A1AA] mt-0.5">
                  Downshift{' '}
                  <span className="font-mono text-[#F97316]">
                    m5.xlarge → t3.large
                  </span>{' '}
                  <span className="font-mono text-[#22C55E] font-semibold">
                    (+{formatCurrency(sim.rightSizingSavings)}/mo)
                  </span>
                </div>
              </div>
              <input
                id="sim-rightsize-toggle"
                type="checkbox"
                checked={params.rightSizeHeavyTiers}
                onChange={(e) =>
                  setParams((p) => ({
                    ...p,
                    rightSizeHeavyTiers: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#A3E635] cursor-pointer shrink-0"
              />
            </div>

            {/* Lever 3: Savings Plan Discount */}
            <div className="p-3.5 rounded-xl border border-[#27272A] bg-[#09090B] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sim-discount-slider"
                  className="text-xs font-medium text-[#FAFAFA]"
                >
                  3. Savings Plan / RI Commitment
                </label>
                <span className="font-mono tabular-nums text-xs font-semibold text-[#FAFAFA]">
                  {params.savingsPlanDiscountPct}% off
                </span>
              </div>
              <input
                id="sim-discount-slider"
                type="range"
                min={0}
                max={40}
                step={2}
                value={params.savingsPlanDiscountPct}
                onChange={(e) =>
                  setParams((p) => ({
                    ...p,
                    savingsPlanDiscountPct: Number(e.target.value),
                  }))
                }
                className="w-full h-1.5 bg-[#27272A] rounded-lg accent-[#A3E635] cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span className="text-[#A1A1AA]">0% – 36% RI</span>
                <span className="text-[#22C55E] font-semibold">
                  +{formatCurrency(sim.savingsPlanSavings)}/mo
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: 12-Month Forecast + Compact Before/After Table */}
        <div className="lg:col-span-7 min-h-0 flex flex-col gap-3.5">
          {/* 12-Month Cumulative Trajectory Chart */}
          <section
            aria-label="12-month cumulative spend forecast"
            className="finops-card finops-card-interactive rounded-xl p-4 shrink-0"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
                <TrendingDown
                  className="w-4 h-4 text-[#A3E635]"
                  aria-hidden="true"
                />
                <span>12-Month Cumulative Spend Trajectory</span>
              </h2>
              <div className="flex items-center gap-3 text-[11px] text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-3 h-0.5 bg-[#71717A] inline-block"
                  />
                  <span>Baseline</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-3 h-0.5 bg-[#A3E635] inline-block"
                  />
                  <span>Optimized</span>
                </span>
              </div>
            </div>

            <div className="mt-2 w-full">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-auto max-h-[165px]"
                role="img"
                aria-label="12-month cumulative baseline vs optimized cloud spend chart"
              >
                <defs>
                  <linearGradient
                    id="sim-savings-grad"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#A3E635" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#A3E635" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {yTicks.map((tick) => {
                  const y = yAt(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke={
                          tick === 0
                            ? 'rgba(255,255,255,0.12)'
                            : 'rgba(255,255,255,0.04)'
                        }
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-[#71717A] text-[10px] font-mono"
                      >
                        ${tick.toLocaleString('en-US')}
                      </text>
                    </g>
                  );
                })}
                <path d={savingsArea} fill="url(#sim-savings-grad)" />
                <path
                  d={baselineLine}
                  fill="none"
                  stroke="#71717A"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
                <path
                  d={projectedLine}
                  fill="none"
                  stroke="#A3E635"
                  strokeWidth="2"
                />
                {sim.twelveMonthForecast.map((pt, i) => (
                  <g key={pt.label}>
                    {(i === 0 || i === 5 || i === 11) && (
                      <>
                        <circle
                          cx={xAt(i)}
                          cy={yAt(pt.cumulativeBaseline)}
                          r="3"
                          fill="#09090B"
                          stroke="#71717A"
                          strokeWidth="1.75"
                        />
                        <circle
                          cx={xAt(i)}
                          cy={yAt(pt.cumulativeProjected)}
                          r="3.5"
                          fill="#09090B"
                          stroke="#A3E635"
                          strokeWidth="2"
                        />
                      </>
                    )}
                    <text
                      x={xAt(i)}
                      y={chartH - 6}
                      textAnchor="middle"
                      className="fill-[#71717A] text-[10px] font-mono"
                    >
                      {pt.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </section>

          {/* Department Before vs After Table */}
          <section
            aria-label="Departmental before and after simulation table"
            className="finops-card rounded-xl overflow-hidden flex-1 min-h-0 flex flex-col"
          >
            <div className="px-4 py-2.5 border-b border-[#27272A] bg-[#0D0D0F] flex items-center justify-between gap-2 shrink-0">
              <h3 className="font-display text-xs font-semibold text-[#FAFAFA]">
                Departmental Budget Impact (Before vs. After)
              </h3>
              {sim.rescuedDepartments.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#22C55E]">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {sim.rescuedDepartments.length} rescued to budget
                  </span>
                </span>
              )}
            </div>

            <div className="overflow-auto flex-1 min-h-0">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#27272A] bg-[#09090B] text-[11px] font-medium text-[#A1A1AA]">
                    <th className="py-2 px-3.5">Department</th>
                    <th className="py-2 px-3 text-right">Budget</th>
                    <th className="py-2 px-3 text-right">Baseline</th>
                    <th className="py-2 px-3 text-right">Projected</th>
                    <th className="py-2 px-3 text-right">Savings</th>
                    <th className="py-2 px-3.5">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A] text-xs">
                  {sim.departmentRows.map((row) => (
                    <tr
                      key={row.clientId}
                      className="hover:bg-[#18181B] transition-colors"
                    >
                      <td className="py-2 px-3.5 font-mono font-semibold text-[#FAFAFA] whitespace-nowrap">
                        {row.clientId}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
                        {formatCurrency(row.monthlyBudget)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#71717A] whitespace-nowrap">
                        {formatCurrency(row.baselineSpend)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#FAFAFA] whitespace-nowrap">
                        {formatCurrency(row.projectedSpend)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#22C55E] whitespace-nowrap">
                        -{formatCurrency(row.savings)}
                      </td>
                      <td className="py-2 px-3.5 whitespace-nowrap">
                        {row.rescuedFromOverrun ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#052E16] text-[#22C55E] border border-[#14532D]">
                            <CheckCircle2
                              className="w-3 h-3"
                              aria-hidden="true"
                            />
                            <span>Rescued</span>
                          </span>
                        ) : row.projectedStatus === 'OVER_BUDGET' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#450A0A] text-[#EF4444] border border-[#7F1D1D]">
                            Over Cap
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#18181B] text-[#A1A1AA] border border-[#27272A]">
                            Healthy
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
