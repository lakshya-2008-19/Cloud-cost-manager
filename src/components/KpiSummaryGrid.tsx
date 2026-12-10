import { AlertCircle, CheckCircle2, Flame } from 'lucide-react';
import { formatCurrency, formatHours, formatMinutes } from '../lib/formatters';
import type { AuditKpis } from '../types/audit';

interface KpiSummaryGridProps {
  kpis: AuditKpis;
  thresholdMinutes: number;
  departmentFilter: string;
}

export function KpiSummaryGrid({
  kpis,
  thresholdMinutes,
  departmentFilter,
}: KpiSummaryGridProps) {
  const hasWaste = kpis.totalFlaggedWaste > 0;
  const hasOverruns = kpis.budgetOverrunCount > 0;

  return (
    <section
      aria-label="Key financial audit indicators"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      {/* 1. Total Valid Spend */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Total Valid Spend
          </span>
          <span className="text-xs text-slate-400 font-mono">
            {departmentFilter}
          </span>
        </div>
        <div className="mt-3 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
          {formatCurrency(kpis.totalValidSpend)}
        </div>
        <p className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
          <span className="font-mono tabular-nums text-slate-700 font-medium">
            {kpis.validSessionCount}
          </span>
          <span>validated sessions audited</span>
        </p>
      </div>

      {/* 2. Total Flagged Waste ($) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Total Flagged Waste
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
              hasWaste
                ? 'bg-amber-100 text-amber-900'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {hasWaste ? 'Recoverable' : 'Zero Waste'}
          </span>
        </div>
        <div
          className={`mt-3 font-mono tabular-nums text-2xl sm:text-3xl font-semibold tracking-tight ${
            hasWaste ? 'text-amber-700' : 'text-slate-900'
          }`}
        >
          {formatCurrency(kpis.totalFlaggedWaste)}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          <span className="font-mono tabular-nums font-medium text-slate-700">
            {kpis.wasteSharePct.toFixed(1)}%
          </span>{' '}
          of spend over{' '}
          <span className="font-mono tabular-nums">{thresholdMinutes}m</span>
        </p>
      </div>

      {/* 3. Active Vampire Server Count */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Active Vampire Servers
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
              kpis.activeVampireCount > 0
                ? 'bg-red-100 text-red-800'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {kpis.activeVampireCount > 0 ? (
              <>
                <Flame className="w-3 h-3" aria-hidden="true" />
                <span>Spike Alert</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                <span>Nominal</span>
              </>
            )}
          </span>
        </div>
        <div
          className={`mt-3 font-mono tabular-nums text-2xl sm:text-3xl font-semibold tracking-tight ${
            kpis.activeVampireCount > 0 ? 'text-red-700' : 'text-slate-900'
          }`}
        >
          {kpis.activeVampireCount}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Longest run:{' '}
          <span className="font-mono tabular-nums font-medium text-slate-700">
            {kpis.longestRuntimeMinutes > 0
              ? `${formatMinutes(kpis.longestRuntimeMinutes)} (${formatHours(kpis.longestRuntimeMinutes)})`
              : '—'}
          </span>
        </p>
      </div>

      {/* 4. Budget Overrun Alerts */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Budget Overrun Alerts
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
              hasOverruns
                ? 'bg-red-100 text-red-800'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {hasOverruns ? (
              <>
                <AlertCircle className="w-3 h-3" aria-hidden="true" />
                <span>Over Budget</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                <span>Healthy</span>
              </>
            )}
          </span>
        </div>
        <div
          className={`mt-3 font-mono tabular-nums text-2xl sm:text-3xl font-semibold tracking-tight ${
            hasOverruns ? 'text-red-700' : 'text-emerald-700'
          }`}
        >
          {kpis.budgetOverrunCount}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          <span className="font-mono tabular-nums font-medium text-slate-700">
            {kpis.budgetOverrunCount} of {kpis.totalDepartments}
          </span>{' '}
          {kpis.totalDepartments === 1 ? 'department' : 'departments'} exceeding
          cap
        </p>
      </div>
    </section>
  );
}
