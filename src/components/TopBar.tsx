import { motion } from 'motion/react';
import { Download, Loader2 } from 'lucide-react';

export type WorkspaceView =
  | 'overview'
  | 'chargebacks'
  | 'anomalies'
  | 'simulator'
  | 'ledger'
  | 'upload';

export interface SlideDefinition {
  id: WorkspaceView;
  step: number;
  shortLabel: string;
  title: string;
  subtitle: string;
}

export const SLIDE_DEFINITIONS: SlideDefinition[] = [
  {
    id: 'overview',
    step: 1,
    shortLabel: 'Summary',
    title: 'Executive Cost Intelligence',
    subtitle: 'Real-time cloud spend, savings trajectory, and top optimization opportunities.',
  },
  {
    id: 'chargebacks',
    step: 2,
    shortLabel: 'Chargebacks',
    title: 'Departmental Budget & Chargebacks',
    subtitle: 'Monthly budget vs. audited spend, compute tier mix, and variance by cost center.',
  },
  {
    id: 'anomalies',
    step: 3,
    shortLabel: 'Anomalies',
    title: 'Actionable Recommendations & Remediation',
    subtitle: 'Flagged vampire servers, confidence-scored waste alerts, and executable runbooks.',
  },
  {
    id: 'simulator',
    step: 4,
    shortLabel: 'Simulator',
    title: 'What-If Optimization & 12-Month Forecast',
    subtitle: 'Model auto-stop caps, tier right-sizing, and savings plan commitments.',
  },
  {
    id: 'ledger',
    step: 5,
    shortLabel: 'Ledger',
    title: 'Session Ledger, Rate Card & Invoice Preview',
    subtitle: 'Searchable audit trail, active rate schedule, and live client_invoices.csv output.',
  },
  {
    id: 'upload',
    step: 6,
    shortLabel: 'Upload CSV',
    title: 'Custom FinOps CSV Ingestion',
    subtitle: 'Upload or edit usage_logs.csv, rate_card.csv, and budgets.csv datasets.',
  },
];

interface TopBarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  onExportInvoices: () => void;
  canExport: boolean;
  isExporting: boolean;
}

export function TopBar({
  activeView,
  onSelectView,
  onExportInvoices,
  canExport,
  isExporting,
}: TopBarProps) {
  return (
    <header className="bg-[#09090B] text-[#FAFAFA] border-b border-[#27272A] shrink-0 z-20">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
        {/* Zone 1: Brand Lockup (matches LoginScreen exactly) */}
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('overview');
          }}
          className="inline-flex items-center gap-2.5 font-display text-sm sm:text-[15px] font-semibold tracking-tight text-[#FAFAFA] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] rounded-lg"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-lg bg-[#121214] border border-[#27272A] flex items-center justify-center shrink-0"
          >
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="w-4 h-4 text-[#A3E635]"
            >
              <path
                d="M3.5 13.5L7.5 9.5L10.5 12L16.5 5.5"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M12.5 5.5H16.5V9.5"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span>Cloud Cost Optimizer</span>
        </a>

        {/* Zone 2: Matte Carbon Slide Navigation Tabs */}
        <nav
          aria-label="Primary slide navigation"
          className="hidden md:flex items-center gap-0.5 p-1 rounded-xl bg-[#121214] border border-[#27272A]"
        >
          {SLIDE_DEFINITIONS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative z-10 px-2.5 lg:px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] ${
                  isActive
                    ? 'text-[#FAFAFA]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="topbar-nav-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    aria-hidden="true"
                    className="absolute inset-0 bg-[#18181B] border border-[#3F3F46] rounded-lg -z-10"
                  />
                )}
                <span
                  className={`font-mono text-[10px] mr-1 hidden xl:inline ${
                    isActive ? 'text-[#A3E635]' : 'text-[#52525B]'
                  }`}
                >
                  0{item.step}
                </span>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single High-Contrast Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onExportInvoices}
            disabled={!canExport || isExporting}
            aria-label="Export Itemized Invoices (CSV)"
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAFAFA] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B]"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden xl:inline">Export Invoices (CSV)</span>
            <span className="xl:hidden">Export CSV</span>
          </button>
        </div>
      </div>

      {/* Mobile slide navigation strip */}
      <nav
        aria-label="Mobile slide navigation"
        className="md:hidden border-t border-[#27272A] px-3 py-1.5 flex items-center gap-1 overflow-x-auto bg-[#09090B]"
      >
        {SLIDE_DEFINITIONS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-[#18181B] text-[#FAFAFA] border border-[#3F3F46]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {item.step}. {item.shortLabel}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
