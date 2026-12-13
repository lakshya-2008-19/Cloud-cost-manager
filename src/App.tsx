import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Flame,
  LogOut,
  SlidersHorizontal,
  Terminal,
  UserRound,
} from 'lucide-react';
import { AnomalyRegister } from './components/AnomalyRegister';
import { ChargebackBarChart } from './components/ChargebackBarChart';
import { ChargebackTable } from './components/ChargebackTable';
import { CsvUploadPanel } from './components/CsvUploadPanel';
import { EmptyWorkspaceState } from './components/EmptyWorkspaceState';
import { FilterDrawer } from './components/FilterDrawer';
import { HeroSpendForecastChart } from './components/HeroSpendForecastChart';
import { KpiSummaryGrid } from './components/KpiSummaryGrid';
import { LoginScreen } from './components/LoginScreen';
import { RemediationPanel } from './components/RemediationPanel';
import { SessionLedgerView } from './components/SessionLedgerView';
import {
  SLIDE_DEFINITIONS,
  TopBar,
  type WorkspaceView,
} from './components/TopBar';
import { WhatIfSimulatorView } from './components/WhatIfSimulatorView';
import {
  DEFAULT_THRESHOLD_MINUTES,
  downloadInvoicesCsv,
  evaluateAuditViaPython,
  fetchSampleAuditData,
  logoutSession,
  processCustomAuditCsvs,
} from './lib/api';
import { evaluateAuditDataset } from './lib/auditEngine';
import type {
  AuditEvaluation,
  ParsedAuditDataset,
  SampleScenarioId,
} from './types/audit';
import type { AuthSession } from './types/auth';

function getInitialAuthSession(): AuthSession | null {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return {
        user: {
          id: 'guest-session',
          identifier: 'guest@local-session',
          displayName: 'Guest Auditor',
          role: 'IT Finance Manager',
          createdAt: new Date().toISOString(),
        },
        token: null,
        isGuest: true,
      };
    }
  }
  return null;
}

const SLIDE_ORDER: WorkspaceView[] = SLIDE_DEFINITIONS.map((s) => s.id);

const SLIDE_TRANSITION = {
  duration: 0.22,
  ease: [0.16, 1, 0.3, 1] as const,
};

export default function App() {
  const [authSession, setAuthSession] = useState<AuthSession | null>(
    getInitialAuthSession
  );
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [slideDirection, setSlideDirection] = useState<number>(1);
  const [anomalySubTab, setAnomalySubTab] = useState<'register' | 'runbook'>(
    'register'
  );
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState<boolean>(false);
  const [dataset, setDataset] = useState<ParsedAuditDataset | null>(null);
  const [activeScenario, setActiveScenario] =
    useState<SampleScenarioId>('default');
  const [thresholdMinutes, setThresholdMinutes] = useState<number>(
    DEFAULT_THRESHOLD_MINUTES
  );
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [queuedShutdownIds, setQueuedShutdownIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSubmittingCsv, setIsSubmittingCsv] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const activeIndex = SLIDE_ORDER.indexOf(activeView);
  const currentSlide = SLIDE_DEFINITIONS[activeIndex] ?? SLIDE_DEFINITIONS[0];
  const prevIndexRef = useRef<number>(activeIndex);

  const navigateToSlide = useCallback((nextView: WorkspaceView) => {
    const nextIdx = SLIDE_ORDER.indexOf(nextView);
    const currIdx = prevIndexRef.current;
    setSlideDirection(nextIdx >= currIdx ? 1 : -1);
    prevIndexRef.current = nextIdx;
    setActiveView(nextView);
  }, []);

  const loadSampleData = useCallback(
    async (
      showFeedback = false,
      scenarioId: SampleScenarioId = 'default'
    ) => {
      setIsLoading(true);
      setErrorBanner(null);
      if (!showFeedback) {
        setStatusNotice(null);
      }
      try {
        const response = await fetchSampleAuditData(
          DEFAULT_THRESHOLD_MINUTES,
          'ALL',
          scenarioId
        );
        setDataset(response.dataset);
        setActiveScenario(scenarioId);
        setThresholdMinutes(DEFAULT_THRESHOLD_MINUTES);
        setDepartmentFilter('ALL');
        setQueuedShutdownIds(new Set());
        if (activeView === 'upload') {
          navigateToSlide('overview');
        }
        if (showFeedback) {
          setStatusNotice(
            `Loaded "${response.dataset.datasetLabel}": ${response.dataset.validSessions.length} valid sessions audited and ${response.dataset.skippedRows.length} invalid rows isolated.`
          );
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Unable to load sample audit dataset.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [activeView, navigateToSlide]
  );

  useEffect(() => {
    if (authSession && !dataset) {
      void loadSampleData(false, 'default');
    }
  }, [authSession, dataset, loadSampleData]);

  const handleAuthenticated = (session: AuthSession) => {
    setAuthSession(session);
    prevIndexRef.current = 0;
    setActiveView('overview');
    setIsFilterDrawerOpen(false);
    setErrorBanner(null);
    setStatusNotice(null);
  };

  const handleSignOut = async () => {
    const token = authSession?.token ?? null;
    setAuthSession(null);
    setIsFilterDrawerOpen(false);
    setErrorBanner(null);
    setStatusNotice(null);
    prevIndexRef.current = 0;
    setActiveView('overview');
    await logoutSession(token);
  };

  const [pythonEvalCache, setPythonEvalCache] = useState<{
    datasetLoadedAt: string;
    thresholdMinutes: number;
    departmentFilter: string;
    allEval: AuditEvaluation;
    filteredEval: AuditEvaluation;
  } | null>(null);

  useEffect(() => {
    if (!dataset) {
      setPythonEvalCache(null);
      return;
    }

    const controller = new AbortController();
    const loadedAt = dataset.loadedAt;
    void Promise.all([
      evaluateAuditViaPython(dataset, thresholdMinutes, 'ALL', controller.signal),
      departmentFilter === 'ALL'
        ? Promise.resolve(null)
        : evaluateAuditViaPython(
            dataset,
            thresholdMinutes,
            departmentFilter,
            controller.signal
          ),
    ])
      .then(([allEval, filteredEval]) => {
        setPythonEvalCache({
          datasetLoadedAt: loadedAt,
          thresholdMinutes,
          departmentFilter,
          allEval,
          filteredEval: filteredEval ?? allEval,
        });
      })
      .catch(() => {
        // Ignore aborted requests when slider/filter changes rapidly
      });

    return () => controller.abort();
  }, [dataset, thresholdMinutes, departmentFilter]);

  const allDepartmentsEvaluation = useMemo(() => {
    if (!dataset) return null;
    if (
      pythonEvalCache &&
      pythonEvalCache.datasetLoadedAt === dataset.loadedAt &&
      pythonEvalCache.thresholdMinutes === thresholdMinutes
    ) {
      return pythonEvalCache.allEval;
    }
    return evaluateAuditDataset(dataset, thresholdMinutes, 'ALL');
  }, [dataset, thresholdMinutes, pythonEvalCache]);

  const evaluation = useMemo(() => {
    if (!dataset) return null;
    if (
      pythonEvalCache &&
      pythonEvalCache.datasetLoadedAt === dataset.loadedAt &&
      pythonEvalCache.thresholdMinutes === thresholdMinutes &&
      pythonEvalCache.departmentFilter === departmentFilter
    ) {
      return pythonEvalCache.filteredEval;
    }
    return evaluateAuditDataset(dataset, thresholdMinutes, departmentFilter);
  }, [dataset, thresholdMinutes, departmentFilter, pythonEvalCache]);

  const queuedSavings = useMemo(() => {
    if (!evaluation) return 0;
    return evaluation.anomalies
      .filter((a) => queuedShutdownIds.has(a.sessionId))
      .reduce((sum, a) => sum + a.estimatedWaste, 0);
  }, [evaluation, queuedShutdownIds]);

  const handleToggleShutdownQueue = (sessionId: string) => {
    setQueuedShutdownIds((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else {
        next.add(sessionId);
      }
      return next;
    });
  };

  const handleQueueAllAnomalies = () => {
    if (!evaluation) return;
    setQueuedShutdownIds(new Set(evaluation.anomalies.map((a) => a.sessionId)));
  };

  const handleClearShutdownQueue = () => {
    setQueuedShutdownIds(new Set());
  };

  const handleCustomCsvAudit = async (payload: {
    usageCsv: string;
    rateCardCsv: string;
    budgetsCsv: string;
    datasetLabel: string;
  }) => {
    setIsSubmittingCsv(true);
    setErrorBanner(null);
    setStatusNotice(null);
    try {
      const response = await processCustomAuditCsvs({
        ...payload,
        thresholdMinutes,
        departmentFilter: 'ALL',
      });
      setDataset(response.dataset);
      setDepartmentFilter('ALL');
      setQueuedShutdownIds(new Set());
      navigateToSlide('overview');
      setStatusNotice(
        `Audited "${response.dataset.datasetLabel}": ${response.dataset.validSessions.length} valid sessions processed, ${response.dataset.skippedRows.length} rows skipped.`
      );
    } finally {
      setIsSubmittingCsv(false);
    }
  };

  const handleExportInvoices = async () => {
    if (!dataset) return;
    setIsExporting(true);
    setErrorBanner(null);
    try {
      await downloadInvoicesCsv({
        usageCsv: dataset.rawCsvs.usageCsv,
        rateCardCsv: dataset.rawCsvs.rateCardCsv,
        budgetsCsv: dataset.rawCsvs.budgetsCsv,
        thresholdMinutes,
        departmentFilter,
      });
      setStatusNotice(
        `Downloaded client_invoices.csv (${departmentFilter} scope, ${thresholdMinutes}m threshold).`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Failed to export itemized invoices CSV.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleClearAudit = () => {
    setDataset(null);
    setDepartmentFilter('ALL');
    setThresholdMinutes(DEFAULT_THRESHOLD_MINUTES);
    setQueuedShutdownIds(new Set());
    setErrorBanner(null);
    setStatusNotice(null);
    navigateToSlide('overview');
  };

  const hasAuditData = Boolean(!isLoading && dataset && evaluation);
  const skippedCount = dataset?.skippedRows.length ?? 0;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {!authSession ? (
          <motion.div
            key="login-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={SLIDE_TRANSITION}
          >
            <LoginScreen onAuthenticated={handleAuthenticated} />
          </motion.div>
        ) : (
          <motion.div
            key="workspace-shell"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SLIDE_TRANSITION}
            className="min-h-screen md:h-screen md:overflow-hidden flex flex-col relative bg-[#09090B] text-[#FAFAFA] bg-[linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[length:100%_36px]"
          >
            <TopBar
              activeView={activeView}
              onSelectView={navigateToSlide}
              onExportInvoices={handleExportInvoices}
              canExport={Boolean(dataset)}
              isExporting={isExporting}
            />

            {/* Main Viewport-Fitted Slide Stage (Zero Page Rolling on Desktop) */}
            <main className="relative z-10 flex-1 min-h-0 w-full max-w-7xl mx-auto px-3 sm:px-5 py-3 sm:py-4 flex flex-col">
              <div className="flex-1 min-h-0 bg-[#121214] rounded-2xl border border-[#27272A] overflow-hidden flex">
                {/* Signature Left Neutral Ledger-Margin Strip (Matches LoginScreen) */}
                <div
                  aria-hidden="true"
                  className="hidden xl:flex w-8 shrink-0 bg-[#0D0D0F] border-r border-[#27272A] flex-col items-center justify-between py-6 select-none"
                >
                  {Array.from({ length: 14 }).map((_, i) => (
                    <span
                      key={i}
                      className="w-2 h-2 rounded-full border border-[#3F3F46] bg-[#09090B]"
                    />
                  ))}
                </div>

                {/* Slide Content Column */}
                <div className="flex-1 min-w-0 min-h-0 flex flex-col">
                  {/* Minimalist Slide Header & Compact Context Bar */}
                  <div className="px-4 sm:px-6 py-3 border-b border-[#27272A] bg-[#0D0D0F] flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#18181B] border border-[#27272A] text-[11px] font-mono font-semibold text-[#A1A1AA]">
                          0{currentSlide.step}
                        </span>
                        <h1 className="font-display text-base sm:text-lg font-semibold text-[#FAFAFA] tracking-tight truncate">
                          {currentSlide.title}
                        </h1>
                      </div>
                      <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">
                        {dataset
                          ? `${dataset.datasetLabel} · ${dataset.validSessions.length}/${dataset.totalInputUsageRows} rows validated`
                          : currentSlide.subtitle}
                      </p>
                    </div>

                    {/* Right: Compact Active Context Badges + Slide-Over Drawer Trigger + User */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {hasAuditData && (
                        <>
                          {skippedCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setIsFilterDrawerOpen(true)}
                              title="Inspect Data Validation & Skipped Rows Log"
                              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono font-medium rounded-lg bg-[#431407] border border-[#7C2D12] text-[#F97316] hover:bg-[#531909] transition-colors cursor-pointer"
                            >
                              <AlertTriangle
                                className="w-3 h-3"
                                aria-hidden="true"
                              />
                              <span>{skippedCount} skipped</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setIsFilterDrawerOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#18181B] border border-[#27272A] text-[#FAFAFA] hover:border-[#3F3F46] hover:bg-[#222226] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <SlidersHorizontal
                              className="w-3.5 h-3.5 text-[#A1A1AA]"
                              aria-hidden="true"
                            />
                            <span>Filters &amp; Policy</span>
                            <span className="hidden lg:inline font-mono text-[11px] text-[#71717A]">
                              ({thresholdMinutes}m · {departmentFilter})
                            </span>
                          </button>
                        </>
                      )}

                      <span
                        aria-hidden="true"
                        className="hidden sm:inline-block h-4 w-px bg-[#27272A]"
                      />

                      <div className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                        <UserRound
                          className="w-3.5 h-3.5 text-[#71717A] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-[#FAFAFA] max-w-[120px] truncate">
                          {authSession.user.displayName}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>

                  {/* Inline Compact Toast Alerts (if active) */}
                  <AnimatePresence initial={false}>
                    {errorBanner && (
                      <motion.div
                        key="error-banner"
                        role="alert"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16 }}
                        className="mx-4 sm:mx-6 mt-3 bg-[#450A0A] border border-[#7F1D1D] rounded-lg px-3.5 py-2 text-xs text-[#FCA5A5] flex items-center justify-between gap-3 shrink-0"
                      >
                        <div className="flex items-center gap-2">
                          <AlertCircle
                            className="w-3.5 h-3.5 text-[#EF4444] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{errorBanner}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setErrorBanner(null)}
                          className="font-semibold text-[#FCA5A5] hover:underline cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </motion.div>
                    )}

                    {statusNotice && (
                      <motion.div
                        key="status-notice"
                        role="status"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16 }}
                        className="mx-4 sm:mx-6 mt-3 bg-[#18181B] border border-[#3F3F46] rounded-lg px-3.5 py-2 text-xs text-[#FAFAFA] flex items-center justify-between gap-3 shrink-0"
                      >
                        <div className="flex items-center gap-2">
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-[#22C55E] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{statusNotice}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setStatusNotice(null)}
                          className="font-medium text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Active Slide Body */}
                  <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden p-4 sm:p-5 flex flex-col">
                    {isLoading ? (
                      <div
                        aria-label="Loading cloud audit data"
                        className="flex-1 min-h-0 flex flex-col gap-4"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 shrink-0">
                          <div className="h-[116px] rounded-xl skeleton-shimmer border border-[#27272A]" />
                          <div className="h-[116px] rounded-xl skeleton-shimmer border border-[#27272A]" />
                          <div className="h-[116px] rounded-xl skeleton-shimmer border border-[#27272A]" />
                          <div className="h-[116px] rounded-xl skeleton-shimmer border border-[#27272A]" />
                        </div>
                        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
                          <div className="lg:col-span-7 rounded-xl skeleton-shimmer border border-[#27272A] min-h-[240px]" />
                          <div className="lg:col-span-5 rounded-xl skeleton-shimmer border border-[#27272A] min-h-[240px]" />
                        </div>
                      </div>
                    ) : activeView === 'upload' ? (
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key="slide-upload"
                          initial={{ opacity: 0, x: slideDirection * 20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: slideDirection * -16 }}
                          transition={SLIDE_TRANSITION}
                          className="flex-1 min-h-0 flex flex-col"
                        >
                          <CsvUploadPanel
                            currentCsvs={dataset?.rawCsvs ?? null}
                            onSubmitAudit={handleCustomCsvAudit}
                            isSubmitting={isSubmittingCsv}
                          />
                        </motion.div>
                      </AnimatePresence>
                    ) : !dataset || !evaluation ? (
                      <div className="flex-1 flex items-center justify-center">
                        <EmptyWorkspaceState
                          onLoadSample={() => void loadSampleData(true, 'default')}
                          onOpenUpload={() => navigateToSlide('upload')}
                          isLoading={isLoading}
                        />
                      </div>
                    ) : (
                      <AnimatePresence mode="wait" initial={false}>
                        {/* SLIDE 1: Minimalist FinOps Overview — 4 KPIs + Hero Spend vs. Forecast + Actionable Recommendations */}
                        {activeView === 'overview' && (
                          <motion.div
                            key="slide-overview"
                            initial={{ opacity: 0, x: slideDirection * 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: slideDirection * -16 }}
                            transition={SLIDE_TRANSITION}
                            className="flex-1 min-h-0 flex flex-col gap-4"
                          >
                            <KpiSummaryGrid
                              kpis={evaluation.kpis}
                              thresholdMinutes={evaluation.thresholdMinutes}
                              departmentFilter={evaluation.departmentFilter}
                              queuedSavings={queuedSavings}
                            />

                            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                              <div className="lg:col-span-7 flex flex-col min-h-0">
                                <HeroSpendForecastChart
                                  totalValidSpend={
                                    evaluation.kpis.totalValidSpend
                                  }
                                  totalFlaggedWaste={
                                    evaluation.kpis.totalFlaggedWaste
                                  }
                                  queuedSavings={queuedSavings}
                                  departmentFilter={evaluation.departmentFilter}
                                />
                              </div>

                              <div className="lg:col-span-5 flex flex-col min-h-0">
                                <AnomalyRegister
                                  compact
                                  anomalies={evaluation.anomalies}
                                  thresholdMinutes={evaluation.thresholdMinutes}
                                  departmentFilter={evaluation.departmentFilter}
                                  queuedShutdownIds={queuedShutdownIds}
                                  onToggleShutdownQueue={
                                    handleToggleShutdownQueue
                                  }
                                  onOpenFullRegister={() =>
                                    navigateToSlide('anomalies')
                                  }
                                />
                              </div>
                            </div>
                          </motion.div>
                        )}

                        {/* SLIDE 2: Departmental Chargebacks & Budget Variance */}
                        {activeView === 'chargebacks' && (
                          <motion.div
                            key="slide-chargebacks"
                            initial={{ opacity: 0, x: slideDirection * 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: slideDirection * -16 }}
                            transition={SLIDE_TRANSITION}
                            className="flex-1 min-h-0 flex flex-col gap-3.5"
                          >
                            {/* Quick Department Scope Filter Strip */}
                            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                              <span className="text-xs text-[#A1A1AA]">
                                Select any cost center bar or chip to isolate its
                                spend across all slides.
                              </span>
                              <div
                                role="group"
                                aria-label="Filter chargebacks by department"
                                className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#09090B] rounded-lg border border-[#27272A]"
                              >
                                {['ALL', ...evaluation.departmentsList].map(
                                  (dept) => (
                                    <button
                                      key={dept}
                                      type="button"
                                      onClick={() => setDepartmentFilter(dept)}
                                      aria-pressed={
                                        evaluation.departmentFilter === dept
                                      }
                                      className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                                        evaluation.departmentFilter === dept
                                          ? 'bg-[#FAFAFA] text-[#09090B]'
                                          : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                                      }`}
                                    >
                                      {dept}
                                    </button>
                                  )
                                )}
                              </div>
                            </div>

                            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                              <div className="lg:col-span-5 flex flex-col min-h-0">
                                <ChargebackBarChart
                                  chargebacks={evaluation.chargebacks}
                                  sessions={evaluation.sessions}
                                  selectedDepartment={
                                    evaluation.departmentFilter
                                  }
                                  onSelectDepartment={setDepartmentFilter}
                                />
                              </div>
                              <div className="lg:col-span-7 flex flex-col min-h-0">
                                <ChargebackTable
                                  chargebacks={evaluation.chargebacks}
                                  selectedDepartment={
                                    evaluation.departmentFilter
                                  }
                                  onSelectDepartment={setDepartmentFilter}
                                />
                              </div>
                            </div>
                          </motion.div>
                        )}

                        {/* SLIDE 3: Vampire Server Register & Automated Remediation */}
                        {activeView === 'anomalies' && (
                          <motion.div
                            key="slide-anomalies"
                            initial={{ opacity: 0, x: slideDirection * 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: slideDirection * -16 }}
                            transition={SLIDE_TRANSITION}
                            className="flex-1 min-h-0 flex flex-col gap-3.5"
                          >
                            {/* Clean Sub-View Switcher (Zero Vertical Stacking) */}
                            <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
                              <div
                                role="tablist"
                                aria-label="Anomalies slide sections"
                                className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#27272A]"
                              >
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={anomalySubTab === 'register'}
                                  onClick={() => setAnomalySubTab('register')}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                                    anomalySubTab === 'register'
                                      ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                                  }`}
                                >
                                  <Flame
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Vampire Server Register (
                                    {evaluation.anomalies.length})
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  role="tab"
                                  aria-selected={anomalySubTab === 'runbook'}
                                  onClick={() => setAnomalySubTab('runbook')}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                                    anomalySubTab === 'runbook'
                                      ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                                  }`}
                                >
                                  <Terminal
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Remediation Runbook (.sh / .json)
                                  </span>
                                </button>
                              </div>

                              <span className="text-xs text-[#A1A1AA] font-mono tabular-nums">
                                Threshold: {thresholdMinutes}m · Scope:{' '}
                                {departmentFilter}
                              </span>
                            </div>

                            {anomalySubTab === 'register' ? (
                              <AnomalyRegister
                                anomalies={evaluation.anomalies}
                                thresholdMinutes={evaluation.thresholdMinutes}
                                departmentFilter={evaluation.departmentFilter}
                                queuedShutdownIds={queuedShutdownIds}
                                onToggleShutdownQueue={
                                  handleToggleShutdownQueue
                                }
                              />
                            ) : (
                              <RemediationPanel
                                anomalies={evaluation.anomalies}
                                queuedShutdownIds={queuedShutdownIds}
                                totalValidSpend={
                                  evaluation.kpis.totalValidSpend
                                }
                                thresholdMinutes={evaluation.thresholdMinutes}
                                onQueueAll={handleQueueAllAnomalies}
                                onClearQueue={handleClearShutdownQueue}
                              />
                            )}
                          </motion.div>
                        )}

                        {/* SLIDE 4: What-If Optimization Simulator */}
                        {activeView === 'simulator' && (
                          <motion.div
                            key="slide-simulator"
                            initial={{ opacity: 0, x: slideDirection * 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: slideDirection * -16 }}
                            transition={SLIDE_TRANSITION}
                            className="flex-1 min-h-0 flex flex-col"
                          >
                            <WhatIfSimulatorView
                              dataset={dataset}
                              defaultThreshold={thresholdMinutes}
                            />
                          </motion.div>
                        )}

                        {/* SLIDE 5: Validated Session Ledger, Rate Card & Invoice Preview */}
                        {activeView === 'ledger' && (
                          <motion.div
                            key="slide-ledger"
                            initial={{ opacity: 0, x: slideDirection * 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: slideDirection * -16 }}
                            transition={SLIDE_TRANSITION}
                            className="flex-1 min-h-0 flex flex-col"
                          >
                            <SessionLedgerView
                              evaluation={evaluation}
                              rateCard={dataset.rateCard}
                              skippedRows={dataset.skippedRows}
                              totalInputRows={dataset.totalInputUsageRows}
                              onExportInvoices={handleExportInvoices}
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    )}
                  </div>
                </div>
              </div>
            </main>

            {/* Collapsible Slide-Over Drawer for Policy Controls, Scenarios & Validation Log */}
            {dataset && evaluation && (
              <FilterDrawer
                open={isFilterDrawerOpen}
                onClose={() => setIsFilterDrawerOpen(false)}
                thresholdMinutes={thresholdMinutes}
                onThresholdChange={setThresholdMinutes}
                departments={evaluation.departmentsList}
                allChargebacks={allDepartmentsEvaluation?.chargebacks ?? []}
                selectedDepartment={evaluation.departmentFilter}
                onSelectDepartment={setDepartmentFilter}
                activeScenario={activeScenario}
                datasetScenarioId={dataset.scenarioId}
                onLoadScenario={(scenarioId) =>
                  void loadSampleData(true, scenarioId)
                }
                onResetAudit={handleClearAudit}
                isLoading={isLoading}
                skippedRows={dataset.skippedRows}
                validCount={dataset.validSessions.length}
                totalInputRows={dataset.totalInputUsageRows}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
