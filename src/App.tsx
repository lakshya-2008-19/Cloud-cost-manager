import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { AnomalyRegister } from './components/AnomalyRegister';
import { AuditControlBar } from './components/AuditControlBar';
import { ChargebackBarChart } from './components/ChargebackBarChart';
import { ChargebackTable } from './components/ChargebackTable';
import { CsvUploadPanel } from './components/CsvUploadPanel';
import { EmptyWorkspaceState } from './components/EmptyWorkspaceState';
import { KpiSummaryGrid } from './components/KpiSummaryGrid';
import { SessionLedgerView } from './components/SessionLedgerView';
import { TopBar, type WorkspaceView } from './components/TopBar';
import { ValidationLogBanner } from './components/ValidationLogBanner';
import {
  downloadInvoicesCsv,
  fetchSampleAuditData,
  processCustomAuditCsvs,
} from './lib/api';
import {
  DEFAULT_THRESHOLD_MINUTES,
  evaluateAuditDataset,
} from './lib/auditEngine';
import type { ParsedAuditDataset } from './types/audit';

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [dataset, setDataset] = useState<ParsedAuditDataset | null>(null);
  const [thresholdMinutes, setThresholdMinutes] = useState<number>(
    DEFAULT_THRESHOLD_MINUTES
  );
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmittingCsv, setIsSubmittingCsv] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const loadSampleData = useCallback(async () => {
    setIsLoading(true);
    setErrorBanner(null);
    setStatusNotice(null);
    try {
      const response = await fetchSampleAuditData(
        DEFAULT_THRESHOLD_MINUTES,
        'ALL'
      );
      setDataset(response.dataset);
      setThresholdMinutes(DEFAULT_THRESHOLD_MINUTES);
      setDepartmentFilter('ALL');
      setActiveView('overview');
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Unable to load sample audit dataset.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSampleData();
  }, [loadSampleData]);

  // Live deterministic evaluation when threshold slider or department filter changes
  const evaluation = useMemo(() => {
    if (!dataset) return null;
    return evaluateAuditDataset(dataset, thresholdMinutes, departmentFilter);
  }, [dataset, thresholdMinutes, departmentFilter]);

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
      setActiveView('overview');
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
        `Exported client_invoices.csv (${departmentFilter} scope, ${thresholdMinutes}m threshold).`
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
    setErrorBanner(null);
    setStatusNotice(null);
    setActiveView('overview');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        onExportInvoices={handleExportInvoices}
        canExport={Boolean(dataset)}
        isExporting={isExporting}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {errorBanner && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {statusNotice && (
          <div
            role="status"
            className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-900 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              <span>{statusNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Loading skeleton */}
        {isLoading ? (
          <div
            aria-label="Loading cloud audit data"
            className="space-y-6 animate-pulse"
          >
            <div className="h-36 bg-white border border-slate-200 rounded-xl" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="h-32 bg-white border border-slate-200 rounded-xl" />
              <div className="h-32 bg-white border border-slate-200 rounded-xl" />
              <div className="h-32 bg-white border border-slate-200 rounded-xl" />
              <div className="h-32 bg-white border border-slate-200 rounded-xl" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-72 bg-white border border-slate-200 rounded-xl" />
              <div className="h-72 bg-white border border-slate-200 rounded-xl" />
            </div>
          </div>
        ) : activeView === 'upload' ? (
          <CsvUploadPanel
            currentCsvs={dataset?.rawCsvs ?? null}
            onSubmitAudit={handleCustomCsvAudit}
            isSubmitting={isSubmittingCsv}
          />
        ) : !dataset || !evaluation ? (
          <EmptyWorkspaceState
            onLoadSample={loadSampleData}
            onOpenUpload={() => setActiveView('upload')}
            isLoading={isLoading}
          />
        ) : (
          <>
            <AuditControlBar
              datasetLabel={dataset.datasetLabel}
              validSessionCount={dataset.validSessions.length}
              totalInputRows={dataset.totalInputUsageRows}
              thresholdMinutes={thresholdMinutes}
              onThresholdChange={setThresholdMinutes}
              departments={evaluation.departmentsList}
              selectedDepartment={evaluation.departmentFilter}
              onSelectDepartment={setDepartmentFilter}
              onLoadSample={loadSampleData}
              onOpenUpload={() => setActiveView('upload')}
              onClearAudit={handleClearAudit}
              isLoading={isLoading}
            />

            <ValidationLogBanner
              skippedRows={dataset.skippedRows}
              validCount={dataset.validSessions.length}
              totalInputRows={dataset.totalInputUsageRows}
            />

            <KpiSummaryGrid
              kpis={evaluation.kpis}
              thresholdMinutes={evaluation.thresholdMinutes}
              departmentFilter={evaluation.departmentFilter}
            />

            {activeView === 'overview' && (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  <div className="lg:col-span-5 flex flex-col">
                    <ChargebackBarChart
                      chargebacks={evaluation.chargebacks}
                      selectedDepartment={evaluation.departmentFilter}
                      onSelectDepartment={setDepartmentFilter}
                    />
                  </div>
                  <div className="lg:col-span-7 flex flex-col">
                    <ChargebackTable
                      chargebacks={evaluation.chargebacks}
                      selectedDepartment={evaluation.departmentFilter}
                      onSelectDepartment={setDepartmentFilter}
                    />
                  </div>
                </div>

                <AnomalyRegister
                  anomalies={evaluation.anomalies}
                  thresholdMinutes={evaluation.thresholdMinutes}
                  departmentFilter={evaluation.departmentFilter}
                />
              </>
            )}

            {activeView === 'anomalies' && (
              <AnomalyRegister
                anomalies={evaluation.anomalies}
                thresholdMinutes={evaluation.thresholdMinutes}
                departmentFilter={evaluation.departmentFilter}
              />
            )}

            {activeView === 'ledger' && (
              <SessionLedgerView
                sessions={evaluation.sessions}
                rateCard={dataset.rateCard}
                thresholdMinutes={evaluation.thresholdMinutes}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>Enterprise Cloud Cost Optimizer</span>
          <span>
            FinOps Departmental Chargeback &amp; Vampire Server Audit Suite
          </span>
        </div>
      </footer>
    </div>
  );
}
