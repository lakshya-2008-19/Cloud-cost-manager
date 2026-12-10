import { Database, RotateCcw, SlidersHorizontal, Upload } from 'lucide-react';
import { formatHours } from '../lib/formatters';

interface AuditControlBarProps {
  datasetLabel: string;
  validSessionCount: number;
  totalInputRows: number;
  thresholdMinutes: number;
  onThresholdChange: (minutes: number) => void;
  departments: string[];
  selectedDepartment: string;
  onSelectDepartment: (dept: string) => void;
  onLoadSample: () => void;
  onOpenUpload: () => void;
  onClearAudit: () => void;
  isLoading: boolean;
}

const THRESHOLD_PRESETS = [720, 1440, 2160];

export function AuditControlBar({
  datasetLabel,
  validSessionCount,
  totalInputRows,
  thresholdMinutes,
  onThresholdChange,
  departments,
  selectedDepartment,
  onSelectDepartment,
  onLoadSample,
  onOpenUpload,
  onClearAudit,
  isLoading,
}: AuditControlBarProps) {
  const handleNumericInput = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 10080) {
      onThresholdChange(Math.round(parsed));
    }
  };

  return (
    <section
      aria-label="Audit controls and filters"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
    >
      {/* Top row: Dataset context & data source buttons */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Cloud FinOps Audit &amp; Chargeback Console
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-medium text-slate-700">{datasetLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {validSessionCount} of {totalInputRows} usage rows validated
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onLoadSample}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Database className="w-4 h-4" aria-hidden="true" />
            <span>Load Sample Audit Data</span>
          </button>

          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Upload CSVs</span>
          </button>

          <button
            type="button"
            onClick={onClearAudit}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Bottom row: Threshold slider + Department filter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Spike Alert Threshold */}
        <div className="lg:col-span-7 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="threshold-slider"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Spike Alert Threshold</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                {THRESHOLD_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onThresholdChange(preset)}
                    className={`px-2 py-0.5 text-xs font-mono tabular-nums rounded border transition-colors cursor-pointer whitespace-nowrap ${
                      thresholdMinutes === preset
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {preset}m
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="threshold-number" className="sr-only">
                  Spike Alert Threshold in minutes
                </label>
                <input
                  id="threshold-number"
                  type="number"
                  min={60}
                  max={10080}
                  step={60}
                  value={thresholdMinutes}
                  onChange={(e) => handleNumericInput(e.target.value)}
                  className="w-20 px-2 py-1 text-xs font-mono tabular-nums text-right text-slate-900 bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                />
                <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                  min ({formatHours(thresholdMinutes)})
                </span>
              </div>
            </div>
          </div>

          <input
            id="threshold-slider"
            type="range"
            min={60}
            max={3600}
            step={60}
            value={Math.min(3600, Math.max(60, thresholdMinutes))}
            onChange={(e) => onThresholdChange(Number(e.target.value))}
            aria-label="Spike Alert Threshold Slider"
            className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
          />

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>60m (1h)</span>
            <span>1440m (24h default)</span>
            <span>3600m (60h)</span>
          </div>
        </div>

        {/* Department Filter */}
        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Department Filter
            </span>
            <span className="text-xs text-slate-500">
              {selectedDepartment === 'ALL'
                ? `All ${departments.length} departments`
                : `Filtered: ${selectedDepartment}`}
            </span>
          </div>

          <div
            role="group"
            aria-label="Filter dashboard by department"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onSelectDepartment('ALL')}
              aria-pressed={selectedDepartment === 'ALL'}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                selectedDepartment === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ALL
            </button>
            {departments.map((dept) => {
              const isActive = selectedDepartment === dept;
              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() => onSelectDepartment(dept)}
                  aria-pressed={isActive}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {dept}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
