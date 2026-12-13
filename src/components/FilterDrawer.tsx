import { AnimatePresence, motion } from 'motion/react';
import { Database, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { SAMPLE_SCENARIOS } from '../lib/sampleData';
import type {
  DepartmentChargeback,
  SampleScenarioId,
  SkippedRow,
} from '../types/audit';
import { AuditControlBar } from './AuditControlBar';
import { ValidationLogBanner } from './ValidationLogBanner';

interface FilterDrawerProps {
  open: boolean;
  onClose: () => void;
  thresholdMinutes: number;
  onThresholdChange: (minutes: number) => void;
  departments: string[];
  allChargebacks: DepartmentChargeback[];
  selectedDepartment: string;
  onSelectDepartment: (dept: string) => void;
  activeScenario: SampleScenarioId;
  datasetScenarioId?: SampleScenarioId | 'custom';
  onLoadScenario: (scenarioId: SampleScenarioId) => void;
  onResetAudit: () => void;
  isLoading: boolean;
  skippedRows: SkippedRow[];
  validCount: number;
  totalInputRows: number;
}

export function FilterDrawer({
  open,
  onClose,
  thresholdMinutes,
  onThresholdChange,
  departments,
  allChargebacks,
  selectedDepartment,
  onSelectDepartment,
  activeScenario,
  datasetScenarioId,
  onLoadScenario,
  onResetAudit,
  isLoading,
  skippedRows,
  validCount,
  totalInputRows,
}: FilterDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Audit filters, policy settings, and validation log"
        >
          {/* Matte Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70"
          />

          {/* Matte Graphite Slide-Over Panel */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg h-full bg-[#121214] border-l border-[#27272A] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#27272A] bg-[#0D0D0F] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#18181B] border border-[#27272A] text-[#FAFAFA] flex items-center justify-center">
                  <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#FAFAFA]">
                    Audit Policy, Filters &amp; Validation
                  </h2>
                  <p className="text-[11px] text-[#A1A1AA]">
                    Adjust thresholds, isolate departments, or inspect skipped rows.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close policy drawer"
                className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Scenario & Dataset Controls */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#FAFAFA]">
                    Demo Audit Scenarios
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onLoadScenario('default')}
                      disabled={isLoading}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg bg-[#18181B] border border-[#27272A] text-[#FAFAFA] hover:border-[#3F3F46] hover:bg-[#222226] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5 text-[#A3E635]" aria-hidden="true" />
                      <span>Load Sample Audit Data</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onResetAudit();
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {SAMPLE_SCENARIOS.map((sc) => {
                    const isCurrent =
                      datasetScenarioId === sc.id && activeScenario === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => onLoadScenario(sc.id)}
                        aria-pressed={isCurrent}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#FAFAFA] border-[#FAFAFA] text-[#09090B] font-semibold'
                            : 'bg-[#09090B] border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#3F3F46]'
                        }`}
                      >
                        {sc.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Threshold & Department Controls */}
              <AuditControlBar
                thresholdMinutes={thresholdMinutes}
                onThresholdChange={onThresholdChange}
                departments={departments}
                allChargebacks={allChargebacks}
                selectedDepartment={selectedDepartment}
                onSelectDepartment={onSelectDepartment}
                stacked
              />

              {/* Validation & Skipped Rows Log */}
              <ValidationLogBanner
                skippedRows={skippedRows}
                validCount={validCount}
                totalInputRows={totalInputRows}
              />
            </div>

            <div className="px-5 py-3 border-t border-[#27272A] bg-[#0D0D0F] flex items-center justify-between text-xs shrink-0">
              <span className="text-[#A1A1AA]">
                Changes recalculate all slides instantaneously.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg bg-[#FAFAFA] text-[#09090B] font-semibold hover:bg-[#E4E4E7] transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
