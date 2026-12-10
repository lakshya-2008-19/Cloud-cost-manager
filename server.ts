import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_THRESHOLD_MINUTES,
  evaluateAuditDataset,
  generateInvoicesCsv,
  processAuditCsvs,
} from './src/lib/auditEngine';
import {
  CSV_TEMPLATES,
  SAMPLE_BUDGETS_CSV,
  SAMPLE_RATE_CARD_CSV,
  SAMPLE_USAGE_LOGS_CSV,
} from './src/lib/sampleData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function parseThresholdParam(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100000) {
    return DEFAULT_THRESHOLD_MINUTES;
  }
  return Math.round(num);
}

function parseNonEmptyString(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? raw : null;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/audit/sample', (req, res) => {
    try {
      const thresholdMinutes = parseThresholdParam(
        req.query.threshold ?? DEFAULT_THRESHOLD_MINUTES
      );
      const departmentFilter =
        typeof req.query.department === 'string' && req.query.department.trim()
          ? req.query.department.trim()
          : 'ALL';

      const dataset = processAuditCsvs({
        usageCsv: SAMPLE_USAGE_LOGS_CSV,
        rateCardCsv: SAMPLE_RATE_CARD_CSV,
        budgetsCsv: SAMPLE_BUDGETS_CSV,
        datasetLabel: 'Enterprise Sample Audit (Q4 Billing Cycle)',
      });
      const evaluation = evaluateAuditDataset(
        dataset,
        thresholdMinutes,
        departmentFilter
      );
      res.json({ dataset, evaluation });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to load sample audit data.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/audit/process', (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }

      const usageCsv = parseNonEmptyString(body.usageCsv);
      const rateCardCsv = parseNonEmptyString(body.rateCardCsv);
      const budgetsCsv = parseNonEmptyString(body.budgetsCsv);

      if (!usageCsv || !rateCardCsv || !budgetsCsv) {
        res.status(400).json({
          error:
            'All three CSV datasets (usage_logs.csv, rate_card.csv, budgets.csv) are required.',
        });
        return;
      }

      const datasetLabel =
        typeof body.datasetLabel === 'string' && body.datasetLabel.trim()
          ? body.datasetLabel.trim().slice(0, 120)
          : 'Custom Uploaded CSV Audit';
      const thresholdMinutes = parseThresholdParam(
        body.thresholdMinutes ?? DEFAULT_THRESHOLD_MINUTES
      );
      const departmentFilter =
        typeof body.departmentFilter === 'string' && body.departmentFilter.trim()
          ? body.departmentFilter.trim()
          : 'ALL';

      const dataset = processAuditCsvs({
        usageCsv,
        rateCardCsv,
        budgetsCsv,
        datasetLabel,
      });
      const evaluation = evaluateAuditDataset(
        dataset,
        thresholdMinutes,
        departmentFilter
      );

      res.json({ dataset, evaluation });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to process uploaded CSVs.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/audit/export', (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }

      const usageCsv = parseNonEmptyString(body.usageCsv);
      const rateCardCsv = parseNonEmptyString(body.rateCardCsv);
      const budgetsCsv = parseNonEmptyString(body.budgetsCsv);

      if (!usageCsv || !rateCardCsv || !budgetsCsv) {
        res.status(400).json({
          error: 'Cannot export invoice: audit CSV data is missing.',
        });
        return;
      }

      const thresholdMinutes = parseThresholdParam(
        body.thresholdMinutes ?? DEFAULT_THRESHOLD_MINUTES
      );
      const departmentFilter =
        typeof body.departmentFilter === 'string' && body.departmentFilter.trim()
          ? body.departmentFilter.trim()
          : 'ALL';

      const dataset = processAuditCsvs({
        usageCsv,
        rateCardCsv,
        budgetsCsv,
      });
      const evaluation = evaluateAuditDataset(
        dataset,
        thresholdMinutes,
        departmentFilter
      );
      const csvOutput = generateInvoicesCsv(evaluation);

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="client_invoices.csv"'
      );
      res.status(200).send(csvOutput);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to generate invoice CSV.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/audit/templates/:type', (req, res) => {
    const templateType = req.params.type;
    if (
      templateType !== 'usage_logs' &&
      templateType !== 'rate_card' &&
      templateType !== 'budgets'
    ) {
      res.status(404).json({ error: 'Unknown template type.' });
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${templateType}.csv"`
    );
    res.status(200).send(CSV_TEMPLATES[templateType] + '\r\n');
  });

  if (IS_PRODUCTION) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Enterprise Cloud Cost Optimizer running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
