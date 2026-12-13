import {
  Activity,
  DollarSign,
  Flame,
  Sparkles,
} from 'lucide-react';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';
import { formatCurrency } from '../lib/formatters';
import type { AuditKpis } from '../types/audit';

interface KpiSummaryGridProps {
  kpis: AuditKpis;
  thresholdMinutes: number;
  departmentFilter: string;
  queuedSavings?: number;
}

function MiniSparkline({
  points,
  stroke,
  fillId,
}: {
  points: number[];
  stroke: string;
  fillId: string;
}) {
  const w = 72;
  const h = 24;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = Math.max(1, max - min);
  const coords = points.map((p, i) => {
    const x = (i / Math.max(1, points.length - 1)) * w;
    const y = h - 3 - ((p - min) / range) * (h - 6);
    return { x, y };
  });
  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${w} ${h} L 0 ${h} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-[72px] h-[24px] shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.18" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${fillId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function KpiSummaryGrid({
  kpis,
  thresholdMinutes,
  departmentFilter,
  queuedSavings = 0,
}: KpiSummaryGridProps) {
  const wastePenalty = Math.min(45, kpis.wasteSharePct * 1.15);
  const overrunRatio =
    kpis.totalDepartments > 0
      ? kpis.budgetOverrunCount / kpis.totalDepartments
      : 0;
  const overrunPenalty = overrunRatio * 28;
  const remediationBoost =
    kpis.totalFlaggedWaste > 0
      ? (queuedSavings / kpis.totalFlaggedWaste) * wastePenalty * 0.75
      : 0;
  const optimizationScore = Math.max(
    18,
    Math.min(100, Math.round(100 - wastePenalty - overrunPenalty + remediationBoost))
  );

  const animatedSpend = useAnimatedNumber(kpis.totalValidSpend);
  const animatedSavings = useAnimatedNumber(kpis.totalFlaggedWaste);
  const animatedAlerts = useAnimatedNumber(kpis.activeVampireCount, 280);
  const animatedScore = useAnimatedNumber(optimizationScore, 360);

  const hasWaste = kpis.totalFlaggedWaste > 0;
  const hasOverruns = kpis.budgetOverrunCount > 0;
  const scoreColor =
    optimizationScore >= 80
      ? '#22C55E'
      : optimizationScore >= 55
        ? '#F97316'
        : '#EF4444';
  const scoreTextClass =
    optimizationScore >= 80
      ? 'text-[#22C55E]'
      : optimizationScore >= 55
        ? 'text-[#F97316]'
        : 'text-[#EF4444]';

  return (
    <section
      aria-label="Key financial audit indicators"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 shrink-0"
    >
      {/* 1. Total Monthly Cloud Spend */}
      <div className="finops-card finops-card-interactive rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-medium text-[#A1A1AA]">
              Total Monthly Spend
            </span>
            <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#FAFAFA] tracking-tight leading-none">
              {formatCurrency(animatedSpend)}
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#18181B] border border-[#27272A] text-[#A1A1AA] flex items-center justify-center shrink-0">
            <DollarSign className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#27272A] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono tabular-nums text-[#FAFAFA] font-medium">
              {kpis.validSessionCount}
            </span>
            <span className="text-[#A1A1AA] truncate">
              sessions · {departmentFilter}
            </span>
          </div>
          <MiniSparkline
            points={[52, 58, 56, 64, 71, 68, 76]}
            stroke="#A1A1AA"
            fillId="spark-spend"
          />
        </div>
      </div>

      {/* 2. Projected Savings Identified */}
      <div className="finops-card finops-card-interactive rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-medium text-[#A1A1AA]">
              Projected Savings
            </span>
            <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#22C55E] tracking-tight leading-none">
              {formatCurrency(animatedSavings)}
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#052E16] border border-[#14532D] text-[#22C55E] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#27272A] flex items-center justify-between gap-2 text-xs">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded font-mono tabular-nums text-[11px] font-medium ${
              hasWaste
                ? 'bg-[#052E16] text-[#22C55E] border border-[#14532D]'
                : 'bg-[#18181B] text-[#A1A1AA] border border-[#27272A]'
            }`}
          >
            {hasWaste ? `-${kpis.wasteSharePct.toFixed(1)}% vs baseline` : '0.0% waste'}
          </span>
          <MiniSparkline
            points={hasWaste ? [28, 34, 42, 55, 63, 72, 85] : [60, 62, 61, 63, 62, 64, 65]}
            stroke="#22C55E"
            fillId="spark-savings"
          />
        </div>
      </div>

      {/* 3. Active Waste Alerts */}
      <div className="finops-card finops-card-interactive rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-medium text-[#A1A1AA]">
              Active Waste Alerts
            </span>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={`font-mono tabular-nums text-2xl font-semibold tracking-tight leading-none ${
                  kpis.activeVampireCount > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                }`}
              >
                {Math.round(animatedAlerts)}
              </span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${
                  hasOverruns
                    ? 'bg-[#450A0A] text-[#EF4444] border border-[#7F1D1D]'
                    : 'bg-[#052E16] text-[#22C55E] border border-[#14532D]'
                }`}
              >
                {hasOverruns
                  ? `${kpis.budgetOverrunCount} over cap`
                  : 'Within cap'}
              </span>
            </div>
          </div>
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
              kpis.activeVampireCount > 0
                ? 'bg-[#450A0A] border-[#7F1D1D] text-[#EF4444]'
                : 'bg-[#052E16] border-[#14532D] text-[#22C55E]'
            }`}
          >
            <Flame className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#27272A] flex items-center justify-between gap-2 text-xs">
          <span className="text-[#A1A1AA] font-mono tabular-nums text-[11px] whitespace-nowrap">
            {thresholdMinutes}m cap ·{' '}
            {kpis.longestRuntimeMinutes > 0
              ? `${Math.round(kpis.longestRuntimeMinutes / 60)}h peak`
              : '0h peak'}
          </span>
          <MiniSparkline
            points={
              kpis.activeVampireCount > 0
                ? [22, 30, 26, 48, 65, 58, 82]
                : [30, 24, 18, 16, 12, 10, 8]
            }
            stroke={kpis.activeVampireCount > 0 ? '#EF4444' : '#22C55E'}
            fillId="spark-alerts"
          />
        </div>
      </div>

      {/* 4. Optimization Score (%) */}
      <div className="finops-card finops-card-interactive rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-medium text-[#A1A1AA]">
              Optimization Score
            </span>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span
                className={`font-mono tabular-nums text-2xl font-semibold tracking-tight leading-none ${scoreTextClass}`}
              >
                {Math.round(animatedScore)}%
              </span>
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#18181B] border border-[#27272A] text-[#A1A1AA]">
                {optimizationScore >= 80
                  ? 'Optimal'
                  : optimizationScore >= 55
                    ? 'Needs Tuning'
                    : 'Action Needed'}
              </span>
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#18181B] border border-[#27272A] text-[#A1A1AA] flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#27272A] flex items-center justify-between gap-2 text-xs">
          <span className="text-[#A1A1AA] text-[11px] font-mono tabular-nums truncate">
            {queuedSavings > 0
              ? `+${formatCurrency(queuedSavings)} queued`
              : `${kpis.totalDepartments - kpis.budgetOverrunCount}/${kpis.totalDepartments} depts healthy`}
          </span>
          <MiniSparkline
            points={[58, 61, 64, 62, 68, 74, optimizationScore]}
            stroke={scoreColor}
            fillId="spark-score"
          />
        </div>
      </div>
    </section>
  );
}
