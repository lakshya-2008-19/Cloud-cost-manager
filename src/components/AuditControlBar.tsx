import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { formatHours } from '../lib/formatters';
import type { DepartmentChargeback } from '../types/audit';

interface AuditControlBarProps {
  thresholdMinutes: number;
  onThresholdChange: (minutes: number) => void;
  departments: string[];
  allChargebacks: DepartmentChargeback[];
  selectedDepartment: string;
  onSelectDepartment: (dept: string) => void;
  stacked?: boolean;
}

const THRESHOLD_PRESETS = [
  { minutes: 720, label: '12h · 720m' },
  { minutes: 1440, label: '24h · 1440m' },
  { minutes: 2160, label: '36h · 2160m' },
];

export function AuditControlBar({
  thresholdMinutes,
  onThresholdChange,
  departments,
  allChargebacks,
  selectedDepartment,
  onSelectDepartment,
  stacked = false,
}: AuditControlBarProps) {
  const [draftInput, setDraftInput] = useState(String(thresholdMinutes));

  useEffect(() => {
    setDraftInput(String(thresholdMinutes));
  }, [thresholdMinutes]);

  const handleInputChange = (raw: string) => {
    setDraftInput(raw);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10080) {
      onThresholdChange(Math.round(parsed));
    }
  };

  const handleInputBlur = () => {
    const parsed = Number(draftInput);
    if (!draftInput.trim() || !Number.isFinite(parsed) || parsed < 0) {
      setDraftInput(String(thresholdMinutes));
    } else {
      const clamped = Math.min(10080, Math.max(0, Math.round(parsed)));
      onThresholdChange(clamped);
      setDraftInput(String(clamped));
    }
  };

  const sliderMin = 60;
  const sliderMax = 3600;
  const clampedSlider = Math.min(sliderMax, Math.max(sliderMin, thresholdMinutes));
  const fillPct = ((clampedSlider - sliderMin) / (sliderMax - sliderMin)) * 100;

  const overrunSet = new Set(
    allChargebacks
      .filter((c) => c.status === 'OVER_BUDGET')
      .map((c) => c.clientId)
  );

  return (
    <section
      aria-label="Audit controls and filters"
      className="bg-[#09090B] border border-[#27272A] rounded-xl p-4"
    >
      <div
        className={
          stacked
            ? 'flex flex-col gap-5'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-center'
        }
      >
        {/* Spike Alert Threshold */}
        <div className={stacked ? 'space-y-3' : 'lg:col-span-7 space-y-2.5'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="threshold-slider"
              className="inline-flex items-center gap-2 text-xs font-medium text-[#FAFAFA]"
            >
              <SlidersHorizontal
                className="w-3.5 h-3.5 text-[#A1A1AA]"
                aria-hidden="true"
              />
              <span>Spike Alert Threshold</span>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor="threshold-number" className="sr-only">
                Spike Alert Threshold in minutes
              </label>
              <input
                id="threshold-number"
                type="number"
                min={0}
                max={10080}
                step={60}
                value={draftInput}
                onChange={(e) => handleInputChange(e.target.value)}
                onBlur={handleInputBlur}
                className="w-20 px-2.5 py-1 text-xs font-mono tabular-nums text-right text-[#FAFAFA] bg-[#121214] border border-[#27272A] rounded-lg focus-visible:outline-none focus-visible:border-[#FAFAFA]"
              />
              <span className="text-xs text-[#A1A1AA] font-mono tabular-nums whitespace-nowrap">
                min ({formatHours(thresholdMinutes)})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {THRESHOLD_PRESETS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                onClick={() => onThresholdChange(preset.minutes)}
                className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  thresholdMinutes === preset.minutes
                    ? 'bg-[#FAFAFA] text-[#09090B] font-semibold border-[#FAFAFA]'
                    : 'bg-[#121214] text-[#A1A1AA] border-[#27272A] hover:border-[#3F3F46] hover:text-[#FAFAFA]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="relative flex items-center py-1">
            <div className="w-full h-1.5 bg-[#27272A] rounded-full overflow-hidden pointer-events-none">
              <div
                className="h-full bg-[#A3E635] rounded-full transition-[width] duration-75"
                style={{ width: `${fillPct}%` }}
              />
            </div>
            <input
              id="threshold-slider"
              type="range"
              min={sliderMin}
              max={sliderMax}
              step={60}
              value={clampedSlider}
              onChange={(e) => onThresholdChange(Number(e.target.value))}
              aria-label="Spike Alert Threshold Slider"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <div
              aria-hidden="true"
              className="w-3.5 h-3.5 rounded-full bg-[#FAFAFA] border-2 border-[#09090B] pointer-events-none absolute -translate-x-1/2 transition-[left] duration-75"
              style={{ left: `${fillPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#71717A]">
            <span>60m (1h)</span>
            <span className="text-[#A1A1AA] font-medium">
              1440m (24h default)
            </span>
            <span>3600m (60h)</span>
          </div>
        </div>

        {/* Department Filter */}
        <div
          className={
            stacked
              ? 'pt-4 border-t border-[#27272A] space-y-2.5'
              : 'lg:col-span-5 lg:border-l lg:border-[#27272A] lg:pl-6 space-y-2.5'
          }
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#FAFAFA]">
              Department Scope
            </span>
            <span className="text-xs text-[#A1A1AA]">
              {selectedDepartment === 'ALL'
                ? `All ${departments.length} cost centers`
                : `Isolated: ${selectedDepartment}`}
            </span>
          </div>

          <div
            role="group"
            aria-label="Filter dashboard by department"
            className="flex flex-wrap items-center gap-1 p-1 bg-[#121214] border border-[#27272A] rounded-xl"
          >
            <button
              type="button"
              onClick={() => onSelectDepartment('ALL')}
              aria-pressed={selectedDepartment === 'ALL'}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] ${
                selectedDepartment === 'ALL'
                  ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              ALL
            </button>
            {departments.map((dept) => {
              const isActive = selectedDepartment === dept;
              const isOver = overrunSet.has(dept);
              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() => onSelectDepartment(dept)}
                  aria-pressed={isActive}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] ${
                    isActive
                      ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span>{dept}</span>
                  {isOver && (
                    <span className="text-[10px] font-sans font-bold text-[#EF4444]">
                      !
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
