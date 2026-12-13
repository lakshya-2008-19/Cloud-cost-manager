import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  buildRemediationViaPython,
  type RemediationRunbookResponse,
} from '../lib/api';
import { buildRemediationRunbook } from '../lib/auditEngine';
import { formatCurrency } from '../lib/formatters';
import type { EvaluatedSession } from '../types/audit';

interface RemediationPanelProps {
  anomalies: EvaluatedSession[];
  queuedShutdownIds: Set<string>;
  totalValidSpend: number;
  thresholdMinutes: number;
  onQueueAll: () => void;
  onClearQueue: () => void;
}

export function RemediationPanel({
  anomalies,
  queuedShutdownIds,
  totalValidSpend,
  thresholdMinutes,
  onQueueAll,
  onClearQueue,
}: RemediationPanelProps) {
  const [formatTab, setFormatTab] = useState<'cli' | 'json'>('cli');
  const [copied, setCopied] = useState(false);

  const targets = useMemo(() => {
    const queued = anomalies.filter((a) => queuedShutdownIds.has(a.sessionId));
    return queued.length > 0 ? queued : anomalies;
  }, [anomalies, queuedShutdownIds]);

  const usingExplicitQueue = anomalies.some((a) =>
    queuedShutdownIds.has(a.sessionId)
  );

  const monthlyRecovery = targets.reduce((sum, a) => sum + a.estimatedWaste, 0);
  const postRemediationSpend = Math.max(0, totalValidSpend - monthlyRecovery);
  const annualizedRecovery = monthlyRecovery * 12;

  const [runbook, setRunbook] = useState<RemediationRunbookResponse>(() =>
    buildRemediationRunbook(targets, thresholdMinutes)
  );

  useEffect(() => {
    const controller = new AbortController();
    void buildRemediationViaPython(targets, thresholdMinutes, controller.signal)
      .then((res) => setRunbook(res))
      .catch(() => {
        // Ignore aborted requests
      });
    return () => controller.abort();
  }, [targets, thresholdMinutes]);

  const activeContent = formatTab === 'cli' ? runbook.cliScript : runbook.jsonPlan;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted sandbox
    }
  };

  const handleDownloadRunbook = () => {
    const ext = formatTab === 'cli' ? 'sh' : 'json';
    const mime =
      formatTab === 'cli'
        ? 'text/x-shellscript;charset=utf-8'
        : 'application/json;charset=utf-8';
    const blob = new Blob([activeContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vampire_remediation_plan.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  if (anomalies.length === 0) {
    return (
      <div className="finops-card rounded-xl p-8 text-center flex-1 flex items-center justify-center text-sm text-[#A1A1AA]">
        No flagged anomalies require remediation under the current runtime threshold.
      </div>
    );
  }

  return (
    <section
      aria-label="Automated remediation runbook"
      className="finops-card rounded-xl overflow-hidden flex-1 min-h-0 flex flex-col"
    >
      <div className="px-4 py-3 border-b border-[#27272A] bg-[#0D0D0F] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shrink-0">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
            <span>Remediation Runbook &amp; Recovery Impact</span>
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            {usingExplicitQueue
              ? `Targeting ${targets.length} explicitly queued vampire ${targets.length === 1 ? 'session' : 'sessions'}.`
              : `Previewing remediation across all ${targets.length} flagged anomalies.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onQueueAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#A3E635] text-[#09090B] hover:bg-[#BEF264] transition-colors cursor-pointer whitespace-nowrap"
          >
            <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Optimize All ({anomalies.length})</span>
          </button>
          {usingExplicitQueue && (
            <button
              type="button"
              onClick={onClearQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Queue</span>
            </button>
          )}
        </div>
      </div>

      {/* Recovery Impact Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#27272A] bg-[#09090B] border-b border-[#27272A] shrink-0">
        <div className="px-4 py-3">
          <span className="text-[11px] text-[#A1A1AA]">Post-Remediation Monthly Spend</span>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#FAFAFA]">
            {formatCurrency(postRemediationSpend)}
            <span className="ml-2 text-xs font-normal text-[#71717A] line-through">
              {formatCurrency(totalValidSpend)}
            </span>
          </div>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] text-[#A1A1AA]">Immediate Monthly Recovery</span>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#22C55E]">
            +{formatCurrency(monthlyRecovery)}/mo
          </div>
        </div>
        <div className="px-4 py-3">
          <span className="text-[11px] text-[#A1A1AA]">Annualized Run-Rate Recovery</span>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#A3E635]">
            +{formatCurrency(annualizedRecovery)}/yr
          </div>
        </div>
      </div>

      {/* Generated Script / JSON Viewer */}
      <div className="p-4 flex-1 min-h-0 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div
            role="group"
            aria-label="Remediation output format"
            className="flex items-center gap-1 p-1 bg-[#09090B] border border-[#27272A] rounded-lg"
          >
            <button
              type="button"
              onClick={() => setFormatTab('cli')}
              aria-pressed={formatTab === 'cli'}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                formatTab === 'cli'
                  ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              AWS CLI Runbook (.sh)
            </button>
            <button
              type="button"
              onClick={() => setFormatTab('json')}
              aria-pressed={formatTab === 'json'}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                formatTab === 'json'
                  ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              Change Ticket Plan (.json)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#27272A] bg-[#18181B] text-[#FAFAFA] hover:border-[#3F3F46] cursor-pointer whitespace-nowrap transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadRunbook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download {formatTab === 'cli' ? '.sh' : '.json'}</span>
            </button>
          </div>
        </div>

        <pre className="p-4 rounded-xl bg-[#09090B] border border-[#27272A] text-[#E4E4E7] text-xs font-mono overflow-auto flex-1 min-h-[160px] leading-relaxed">
          <code>{activeContent}</code>
        </pre>
      </div>
    </section>
  );
}
