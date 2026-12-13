import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PYTHON_PORT = Number(process.env.PYTHON_API_PORT) || 8001;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const MAX_PROXY_BODY_BYTES = 2 * 1024 * 1024;

let pythonProcess: ChildProcess | null = null;

function stopPythonBackend(): void {
  if (pythonProcess && !pythonProcess.killed) {
    pythonProcess.kill('SIGTERM');
    pythonProcess = null;
  }
}

function startPythonBackend(): ChildProcess {
  const scriptPath = path.join(__dirname, 'python', 'app.py');
  const child = spawn('python3', [scriptPath], {
    cwd: __dirname,
    shell: false,
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: String(PYTHON_PORT),
      API_ONLY: '1',
      PYTHONUNBUFFERED: '1',
    },
  });

  child.on('exit', (code, signal) => {
    if (signal !== 'SIGTERM' && signal !== 'SIGINT') {
      console.error(
        `[server] Python FinOps backend exited unexpectedly (code=${code}, signal=${signal})`
      );
    }
  });

  pythonProcess = child;
  return child;
}

async function waitForPythonHealth(timeoutMs = 10000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`http://127.0.0.1:${PYTHON_PORT}/api/health`);
      if (resp.ok) {
        return;
      }
    } catch {
      // Backend still starting up
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(
    `Python FinOps backend did not become ready on port ${PYTHON_PORT} within ${timeoutMs}ms.`
  );
}

function proxyApiToPython(req: express.Request, res: express.Response): void {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  let aborted = false;

  req.on('data', (chunk: Buffer) => {
    totalBytes += chunk.length;
    if (totalBytes > MAX_PROXY_BODY_BYTES) {
      aborted = true;
      if (!res.headersSent) {
        res.status(413).json({ error: 'Request payload exceeds the 2 MB limit.' });
      }
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (aborted) return;
    const bodyBuffer = chunks.length > 0 ? Buffer.concat(chunks) : undefined;

    const forwardHeaders: http.OutgoingHttpHeaders = {};
    if (typeof req.headers['content-type'] === 'string') {
      forwardHeaders['content-type'] = req.headers['content-type'];
    }
    if (typeof req.headers.authorization === 'string') {
      forwardHeaders.authorization = req.headers.authorization;
    }
    if (typeof req.headers.accept === 'string') {
      forwardHeaders.accept = req.headers.accept;
    }
    if (bodyBuffer) {
      forwardHeaders['content-length'] = String(bodyBuffer.length);
    }

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: PYTHON_PORT,
        path: req.originalUrl,
        method: req.method,
        headers: forwardHeaders,
      },
      (proxyRes) => {
        const respChunks: Buffer[] = [];
        proxyRes.on('data', (c: Buffer) => respChunks.push(c));
        proxyRes.on('end', () => {
          const status = proxyRes.statusCode ?? 502;
          const contentType = proxyRes.headers['content-type'];
          const contentDisposition = proxyRes.headers['content-disposition'];
          const cacheControl = proxyRes.headers['cache-control'];
          const xContentTypeOptions = proxyRes.headers['x-content-type-options'];

          if (contentType) res.setHeader('Content-Type', contentType);
          if (contentDisposition) {
            res.setHeader('Content-Disposition', contentDisposition);
          }
          if (cacheControl) res.setHeader('Cache-Control', cacheControl);
          if (xContentTypeOptions) {
            res.setHeader('X-Content-Type-Options', xContentTypeOptions);
          }
          res.status(status).send(Buffer.concat(respChunks));
        });
      }
    );

    proxyReq.on('error', () => {
      if (!res.headersSent) {
        res
          .status(502)
          .json({ error: 'Python FinOps backend is temporarily unavailable.' });
      }
    });

    if (bodyBuffer && bodyBuffer.length > 0) {
      proxyReq.write(bodyBuffer);
    }
    proxyReq.end();
  });
}

async function startServer(): Promise<void> {
  process.on('exit', stopPythonBackend);
  process.on('SIGINT', () => {
    stopPythonBackend();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    stopPythonBackend();
    process.exit(0);
  });

  startPythonBackend();
  await waitForPythonHealth();

  const app = express();
  app.disable('x-powered-by');

  // Route every /api/* call directly to the Python 3.11 FinOps server
  app.use('/api', proxyApiToPython);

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
    console.log(
      `Enterprise Cloud Cost Optimizer UI host on http://0.0.0.0:${PORT} (proxying /api/* -> Python on :${PYTHON_PORT})`
    );
  });
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  stopPythonBackend();
  process.exit(1);
});
