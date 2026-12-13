import { useMemo, useState } from 'react';
import { BarChart3, TrendingDown } from 'lucide-react';
import { formatCurrency } from '../lib/formatters';

interface HeroSpendForecastChartProps {
  totalValidSpend: number;
  totalFlaggedWaste: number;
  queuedSavings: number;
  departmentFilter: string;
}

type Timeframe = '7D' | '30D' | '90D';

interface TrajectoryPoint {
  label: string;
  actual: number;
  optimized: number;
}

export function HeroSpendForecastChart({
  totalValidSpend,
  totalFlaggedWaste,
  queuedSavings,
  departmentFilter,
}: HeroSpendForecastChartProps) {
  const [timeframe, setTimeframe] = useState<Timeframe>('30D');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const series: TrajectoryPoint[] = useMemo(() => {
    const baseMonthly = Math.max(10, totalValidSpend);
    const optimizedMonthly = Math.max(
      0,
      baseMonthly - Math.max(totalFlaggedWaste, queuedSavings)
    );

    if (timeframe === '7D') {
      const weights = [0.88, 0.94, 1.02, 1.08, 1.15, 0.96, 0.97];
      const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const dailyActual = baseMonthly / 30;
      const dailyOpt = optimizedMonthly / 30;
      return labels.map((label, i) => ({
        label,
        actual: Math.round(dailyActual * weights[i] * 100) / 100,
        optimized: Math.round(dailyOpt * (0.92 + (i % 3) * 0.05) * 100) / 100,
      }));
    }

    if (timeframe === '90D') {
      const labels = ['M1-W1', 'M1-W3', 'M2-W1', 'M2-W3', 'M3-W1', 'M3-W3'];
      const actualFactors = [0.84, 0.92, 0.98, 1.05, 1.11, 1.18];
      const optFactors = [0.82, 0.88, 0.91, 0.94, 0.96, 0.98];
      return labels.map((label, i) => ({
        label,
        actual: Math.round(baseMonthly * 0.5 * actualFactors[i] * 100) / 100,
        optimized: Math.round(optimizedMonthly * 0.5 * optFactors[i] * 100) / 100,
      }));
    }

    // Default 30D (6 5-day intervals across the billing cycle)
    const labels = ['Day 5', 'Day 10', 'Day 15', 'Day 20', 'Day 25', 'Day 30'];
    const actualFactors = [0.15, 0.31, 0.49, 0.67, 0.84, 1.0];
    const optFactors = [0.15, 0.3, 0.47, 0.65, 0.83, 1.0];
    return labels.map((label, i) => ({
      label,
      actual: Math.round(baseMonthly * actualFactors[i] * 100) / 100,
      optimized: Math.round(optimizedMonthly * optFactors[i] * 100) / 100,
    }));
  }, [totalValidSpend, totalFlaggedWaste, queuedSavings, timeframe]);

  const activePoint =
    hoveredIdx !== null && series[hoveredIdx]
      ? series[hoveredIdx]
      : series[series.length - 1];
  const activeDelta = Math.max(0, activePoint.actual - activePoint.optimized);

  // SVG layout
  const chartW = 620;
  const chartH = 260;
  const padL = 62;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxY = Math.max(10, ...series.map((p) => p.actual));
  const niceMaxY = Math.ceil((maxY * 1.15) / 10) * 10;
  const yTicks = [0, 0.33, 0.66, 1].map((t) => Math.round(niceMaxY * t));

  const xAt = (idx: number) =>
    padL + (idx / Math.max(1, series.length - 1)) * plotW;
  const yAt = (val: number) => padT + plotH - (val / niceMaxY) * plotH;

  const actualLine = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.actual).toFixed(1)}`)
    .join(' ');
  const optimizedLine = series
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.optimized).toFixed(1)}`
    )
    .join(' ');

  const actualArea = `${actualLine} L ${xAt(series.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`;
  const optimizedArea = `${optimizedLine} L ${xAt(series.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`;

  return (
    <section
      aria-label="Actual spend versus optimized forecast chart"
      className="finops-card finops-card-interactive rounded-xl p-4 flex flex-col gap-3 flex-1 min-h-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 shrink-0">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
            <span>Actual Spend vs. Optimized Forecast</span>
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Hover across intervals to inspect spend delta ({departmentFilter} scope).
          </p>
        </div>

        {/* Timeframe Toggle (7D / 30D / 90D) */}
        <div
          role="group"
          aria-label="Forecast timeframe"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#09090B] border border-[#27272A]"
        >
          {(['7D', '30D', '90D'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => {
                setTimeframe(tf);
                setHoveredIdx(null);
              }}
              aria-pressed={timeframe === tf}
              className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-md transition-colors cursor-pointer ${
                timeframe === tf
                  ? 'bg-[#FAFAFA] text-[#09090B]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Live Hover Tooltip Readout Strip */}
      <div className="px-3.5 py-2 rounded-lg bg-[#09090B] border border-[#27272A] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-mono font-semibold text-[#FAFAFA]">
            {activePoint.label}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#A1A1AA]">
            <span className="w-2 h-2 rounded-full bg-[#FAFAFA]" aria-hidden="true" />
            <span>Actual</span>
            <strong className="font-mono tabular-nums text-[#FAFAFA]">
              {formatCurrency(activePoint.actual)}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#A1A1AA]">
            <span className="w-2 h-2 rounded-full bg-[#A3E635]" aria-hidden="true" />
            <span>Optimized</span>
            <strong className="font-mono tabular-nums text-[#A3E635]">
              {formatCurrency(activePoint.optimized)}
            </strong>
          </span>
        </div>

        <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#22C55E]">
          <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Save {formatCurrency(activeDelta)}</span>
        </span>
      </div>

      {/* Interactive SVG Area + Bar Hybrid Visualization */}
      <div className="flex-1 min-h-0 flex items-center">
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="w-full h-full max-h-[290px]"
          role="img"
          aria-label="Area chart comparing actual cloud spend against optimized forecast"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="hero-actual-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FAFAFA" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#FAFAFA" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="hero-opt-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A3E635" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#A3E635" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Ultra-faint Gridlines & Y-Axis */}
          {yTicks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  x2={chartW - padR}
                  y1={y}
                  y2={y}
                  stroke={tick === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)'}
                  strokeWidth={1}
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-[#71717A] text-[10px] font-mono"
                >
                  ${tick.toLocaleString('en-US')}
                </text>
              </g>
            );
          })}

          {/* Subtle Neutral Background Spend Bars */}
          {series.map((pt, i) => {
            const cx = xAt(i);
            const barH = Math.max(2, plotH - (yAt(pt.actual) - padT));
            const isActive = hoveredIdx === i;
            return (
              <rect
                key={`bar-${pt.label}`}
                x={cx - 10}
                y={yAt(pt.actual)}
                width={20}
                height={barH}
                rx={3}
                fill={isActive ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.03)'}
              />
            );
          })}

          {/* Subtle Vertical Gradient Fills */}
          <path d={actualArea} fill="url(#hero-actual-grad)" />
          <path d={optimizedArea} fill="url(#hero-opt-grad)" />

          {/* Crisp 2px Solid Strokes */}
          <path
            d={actualLine}
            fill="none"
            stroke="#FAFAFA"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={optimizedLine}
            fill="none"
            stroke="#A3E635"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Interactive Columns & Crosshair Dots */}
          {series.map((pt, i) => {
            const cx = xAt(i);
            const isActive =
              hoveredIdx === i || (hoveredIdx === null && i === series.length - 1);
            const hitW = plotW / Math.max(1, series.length);
            return (
              <g
                key={pt.label}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
              >
                {isActive && (
                  <line
                    x1={cx}
                    x2={cx}
                    y1={padT}
                    y2={padT + plotH}
                    stroke="#3F3F46"
                    strokeWidth="1"
                    strokeDasharray="2 3"
                  />
                )}
                <circle
                  cx={cx}
                  cy={yAt(pt.actual)}
                  r={isActive ? 4 : 2.5}
                  fill="#09090B"
                  stroke="#FAFAFA"
                  strokeWidth="2"
                />
                <circle
                  cx={cx}
                  cy={yAt(pt.optimized)}
                  r={isActive ? 4 : 2.5}
                  fill="#09090B"
                  stroke="#A3E635"
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={chartH - 8}
                  textAnchor="middle"
                  className={`text-[10px] font-mono ${
                    isActive ? 'fill-[#FAFAFA] font-semibold' : 'fill-[#71717A]'
                  }`}
                >
                  {pt.label}
                </text>
                <rect
                  x={cx - hitW / 2}
                  y={padT}
                  width={hitW}
                  height={plotH + padB}
                  fill="transparent"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
