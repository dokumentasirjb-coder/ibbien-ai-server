import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LISTEN_HOST = process.env.HOST || '0.0.0.0';
const LISTEN_PORT = Number(process.env.PORT || 8000);
const WORKER_COUNT = Math.max(2, Number(process.env.WORKERS || 6));
const WORKER_START_PORT = Number(process.env.WORKER_START_PORT || 8101);
const PUBLIC_DIR = path.join(__dirname, 'public');
const ROUTER_SCRIPT = path.join(
  __dirname,
  'vendor',
  'laravel',
  'framework',
  'src',
  'Illuminate',
  'Foundation',
  'resources',
  'server.php'
);

function resolvePhpBinary() {
  const candidates = [
    process.env.PHP_BIN,
    'C:\\laragon\\bin\\php\\php-8.3.30-Win32-vs16-x64\\php.exe',
    'php',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate === 'php' || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'php';
}

const PHP_BIN = resolvePhpBinary();

const workers = [];
let nextRoundRobin = 0;
let shuttingDown = false;

function spawnWorker(index) {
  const port = WORKER_START_PORT + index;
  const worker = {
    index,
    host: '127.0.0.1',
    port,
    active: 0,
    ready: false,
    proc: null,
  };

  const proc = spawn(
    PHP_BIN,
    [
      '-d',
      'max_execution_time=0',
      '-d',
      'zlib.output_compression=0',
      '-S',
      `127.0.0.1:${port}`,
      ROUTER_SCRIPT,
    ],
    {
      cwd: PUBLIC_DIR,
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    }
  );

  worker.proc = proc;
  worker.ready = true;

  proc.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    if (text.includes('Fatal error') || text.includes('Uncaught')) {
      process.stderr.write(`[worker:${port}] ${text}`);
    }
  });

  proc.on('exit', (code, signal) => {
    worker.ready = false;
    if (!shuttingDown) {
      console.error(`[worker:${port}] exited (code=${code}, signal=${signal}), restarting...`);
      setTimeout(() => {
        if (!shuttingDown) {
          const replacement = spawnWorker(index);
          workers[index] = replacement;
        }
      }, 500);
    }
  });

  return worker;
}

function pickWorker() {
  const readyWorkers = workers.filter((w) => w && w.ready);
  const pool = readyWorkers.length > 0 ? readyWorkers : workers;

  let best = pool[nextRoundRobin % pool.length];
  let bestActive = best.active;

  for (let i = 0; i < pool.length; i += 1) {
    const candidate = pool[(nextRoundRobin + i) % pool.length];
    if (candidate.active < bestActive) {
      best = candidate;
      bestActive = candidate.active;
    }
  }

  nextRoundRobin = (nextRoundRobin + 1) % pool.length;
  return best;
}

function startProxy() {
  for (let i = 0; i < WORKER_COUNT; i += 1) {
    workers.push(spawnWorker(i));
  }

  const server = http.createServer((req, res) => {
    const worker = pickWorker();
    worker.active += 1;

    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        worker.active = Math.max(0, worker.active - 1);
      }
    };

    const proxyHeaders = {
      ...req.headers,
      'x-forwarded-for': req.headers['x-forwarded-for'] || req.socket.remoteAddress || '',
      'x-forwarded-host': req.headers.host || `${LISTEN_HOST}:${LISTEN_PORT}`,
      'x-forwarded-proto': req.headers['x-forwarded-proto'] || 'http',
    };

    const proxyReq = http.request(
      {
        hostname: worker.host,
        port: worker.port,
        path: req.url,
        method: req.method,
        headers: proxyHeaders,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res);

        proxyRes.on('end', release);
        proxyRes.on('close', release);
        proxyRes.on('error', () => {
          release();
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'application/json' });
          }
          res.end(JSON.stringify({ message: 'Koneksi ke worker backend terputus.' }));
        });
      }
    );

    proxyReq.setTimeout(0);

    proxyReq.on('error', (err) => {
      release();
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            message: `Worker backend tidak merespons (${err.code || 'ERR'}).`,
          })
        );
      } else {
        res.end();
      }
    });

    res.on('close', () => {
      if (!res.writableEnded) {
        proxyReq.destroy();
      }
      release();
    });

    req.pipe(proxyReq);
  });

  // Zero timeout limits for long-running SSE token streams
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.keepAliveTimeout = 65000;

  server.listen(LISTEN_PORT, LISTEN_HOST, () => {
    console.log(
      `IBBIEN AI Backend Proxy aktif di http://${LISTEN_HOST}:${LISTEN_PORT} (${WORKER_COUNT} worker PHP paralel: ${PHP_BIN})`
    );
  });

  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close();
    for (const worker of workers) {
      if (worker?.proc && !worker.proc.killed) {
        try {
          worker.proc.kill('SIGTERM');
        } catch {
          // Ignore kill errors on exit
        }
      }
    }
    setTimeout(() => process.exit(0), 250);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startProxy();
