#!/usr/bin/env node
/**
 * My Office Phase 6 Web UI Server (Option 1: Sidecar on port 4311)
 *
 * Serves the Phase 6 UI build from an isolated build directory (.next-ui)
 * and proxies live telemetry, SSE, and APIs to the live Operational Trial runtime on port 4310.
 *
 * Invariants:
 * - Does NOT initialize Trial Monitor, Watchdog, Scheduler, or Collector.
 * - Does NOT alter PID 30696, trialStartAt, or trial-state.json.
 * - Read-only proxy for /api/trial-monitor (blocks mutation requests).
 * - Transparent streaming for /stream (SSE) with Task Auto-Expire.
 */

import http from 'node:http';
import next from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTaskAggregator } from '../src/shared/task-aggregator.js';
import { createCapabilityRegistry } from '../server/control/capability-registry.mjs';
import { createAgentIntegrationState } from '../server/tools/agent-integration-state.mjs';
import { claudeAdapter } from '../server/tools/adapters/claude-adapter.mjs';
import { codexCliAdapter } from '../server/tools/adapters/codex-cli-adapter.mjs';
import { codexAppAdapter } from '../server/tools/adapters/codex-app-adapter.mjs';
import { antigravityAdapter } from '../server/tools/adapters/antigravity-adapter.mjs';
import { genericMcpAdapter } from '../server/tools/adapters/generic-mcp-adapter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Ensure isolated distDir
process.env.OFFICE_DIST_DIR = process.env.OFFICE_DIST_DIR || '.next-ui';

const UI_PORT = Number(process.env.UI_PORT || 4311);
const UI_HOST = process.env.UI_HOST || '127.0.0.1';
const BACKEND_PORT = Number(process.env.BACKEND_PORT || 4310);
const BACKEND_HOST = process.env.BACKEND_HOST || '127.0.0.1';

const agentAdapters = new Map([
  [claudeAdapter.id, claudeAdapter],
  [codexCliAdapter.id, codexCliAdapter],
  [codexAppAdapter.id, codexAppAdapter],
  [antigravityAdapter.id, antigravityAdapter],
  [genericMcpAdapter.id, genericMcpAdapter],
]);

const agentIntegrationState = createAgentIntegrationState({
  storePath: path.resolve(ROOT, 'data', 'tools', 'agent-integration-state.json'),
});

const controlCapabilityRegistry = createCapabilityRegistry({
  adapters: agentAdapters,
  integrationState: agentIntegrationState,
});

const PAGE_FILES = new Set([
  '/favicon.ico',
  '/icon.svg',
  '/apple-icon.png',
  '/opengraph-image.jpg',
  '/twitter-image.jpg',
  '/manifest.webmanifest',
  '/sw.js',
  '/icon-512.png',
]);

const nextApp = next({
  dev: false,
  dir: ROOT,
  hostname: UI_HOST,
  port: UI_PORT,
  conf: {
    distDir: process.env.OFFICE_DIST_DIR,
  },
});
const nextHandle = nextApp.getRequestHandler();

await nextApp.prepare();
console.log(`[Phase 6 Web UI] Next.js prepared using distDir: ${process.env.OFFICE_DIST_DIR}`);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || UI_HOST}`);
  const pathname = url.pathname;

  // 1. Health check for the Web UI instance itself
  if (pathname === '/healthz' || pathname === '/web-ui-health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, instance: 'phase-6-web-ui', port: UI_PORT, pid: process.pid }));
    return;
  }

  // 2. Next.js Static & Page assets (Served directly by port 4311 from .next-ui)
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/assets/') ||
    PAGE_FILES.has(pathname)
  ) {
    nextHandle(req, res);
    return;
  }

  // 3. Office Main Page routes (Served by Next.js from Phase 6 build)
  if (pathname === '/' || pathname === '/index.html' || pathname === '/panel' || pathname === '/pin') {
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (pathname === '/index.html') {
      req.url = '/' + url.search;
    }
    req.headers['x-office-lang'] = 'vi';
    nextHandle(req, res);
    return;
  }

  // 4. Trial Protection: Guard against mutations affecting Operational Trial
  if (pathname.startsWith('/api/trial-monitor') && req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: false,
      error: 'TRIAL_MONITOR_MUTATION_FORBIDDEN_ON_WEB_UI',
      message: 'Operational Trial is protected: mutations are disabled on the Web UI sidecar.'
    }));
    return;
  }

  // 4b. Agent Control Center: Truthful capabilities & binary detection
  if (pathname === '/api/control/agents' && req.method === 'GET') {
    const list = controlCapabilityRegistry.listAgents();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, count: list.length, agents: list }));
    return;
  }

  const agentMatch = pathname.match(/^\/api\/control\/agents\/([a-zA-Z0-9_-]+)$/);
  if (agentMatch && req.method === 'GET') {
    const agentId = agentMatch[1];
    const agent = controlCapabilityRegistry.getAgent(agentId);
    if (!agent) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: `Agent not found: ${agentId}` }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, agent }));
    return;
  }

  // 5. Tasks API: auto-archive expired tasks
  if (pathname === '/api/tasks' && req.method === 'GET') {
    const proxyReq = http.request(
      {
        hostname: BACKEND_HOST,
        port: BACKEND_PORT,
        path: req.url,
        method: req.method,
        headers: {
          ...req.headers,
          host: `${BACKEND_HOST}:${BACKEND_PORT}`,
          origin: `http://${BACKEND_HOST}:${BACKEND_PORT}`,
        },
      },
      (proxyRes) => {
        let body = '';
        proxyRes.on('data', (c) => { body += c.toString(); });
        proxyRes.on('end', () => {
          try {
            const data = JSON.parse(body);
            const agg = createTaskAggregator();
            if (data.tasks) agg.importState(data.tasks);
            if (data.activeTasks) agg.importState({ activeTasks: data.activeTasks });
            const snap = agg.snapshot();
            res.writeHead(proxyRes.statusCode, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, activeTasks: snap.activeTasks, history: snap.history, stats: snap.stats }));
          } catch {
            res.writeHead(proxyRes.statusCode, proxyRes.headers);
            res.end(body);
          }
        });
      }
    );
    proxyReq.on('error', () => {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'BACKEND_OFFLINE' }));
    });
    proxyReq.end();
    return;
  }

  // 6. Proxy SSE stream (/stream) with initial snap auto-expire
  if (pathname === '/stream') {
    const proxyReq = http.request(
      {
        hostname: BACKEND_HOST,
        port: BACKEND_PORT,
        path: req.url,
        method: req.method,
        headers: {
          ...req.headers,
          host: `${BACKEND_HOST}:${BACKEND_PORT}`,
          origin: `http://${BACKEND_HOST}:${BACKEND_PORT}`,
          'x-forwarded-for': req.socket.remoteAddress,
          'x-forwarded-proto': 'http',
          'x-forwarded-host': req.headers.host || `${UI_HOST}:${UI_PORT}`,
        },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode, proxyRes.headers);
        let buf = '';
        let snapHandled = false;

        proxyRes.on('data', (chunk) => {
          if (snapHandled) {
            res.write(chunk);
            return;
          }
          buf += chunk.toString();
          const idx = buf.indexOf('\n\n');
          if (idx !== -1) {
            const firstMsg = buf.slice(0, idx).trim();
            const remainder = buf.slice(idx + 2);
            if (firstMsg.startsWith('data: ')) {
              try {
                const d = JSON.parse(firstMsg.slice(6));
                if (d.k === 'snap') {
                  const agg = createTaskAggregator();
                  if (d.tasks) agg.importState(d.tasks);
                  if (d.feed) agg.load(d.feed);
                  d.tasks = agg.snapshot();
                  res.write(`data: ${JSON.stringify(d)}\n\n`);
                  snapHandled = true;
                  if (remainder.length > 0) res.write(remainder);
                  return;
                }
              } catch (err) {
                console.error('[Web UI Proxy Stream Parse Error]', err.message);
              }
            }
            res.write(buf);
            snapHandled = true;
          }
        });

        proxyRes.on('end', () => res.end());
      }
    );

    proxyReq.on('error', (err) => {
      console.error(`[Web UI Proxy Error] /stream failed: ${err.message}`);
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-store, no-transform',
          'Connection': 'keep-alive',
        });
        res.write('event: status\ndata: {"live":false,"error":"NO TELEMETRY"}\n\n');
        res.end();
      }
    });

    req.pipe(proxyReq);
    return;
  }

  // 7. General Backend API and media proxying
  const isProxiedRoute =
    pathname.startsWith('/api/') ||
    pathname === '/codex-app-event' ||
    pathname.startsWith('/view/') ||
    pathname.startsWith('/thumb/') ||
    pathname === '/health';

  if (isProxiedRoute) {
    const proxyHeaders = {
      ...req.headers,
      host: `${BACKEND_HOST}:${BACKEND_PORT}`,
      origin: `http://${BACKEND_HOST}:${BACKEND_PORT}`,
      'x-forwarded-for': req.socket.remoteAddress,
      'x-forwarded-proto': 'http',
      'x-forwarded-host': req.headers.host || `${UI_HOST}:${UI_PORT}`,
    };

    const proxyReq = http.request(
      {
        hostname: BACKEND_HOST,
        port: BACKEND_PORT,
        path: req.url,
        method: req.method,
        headers: proxyHeaders,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode, proxyRes.headers);
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', (err) => {
      console.error(`[Web UI Proxy Error] Failed to proxy ${pathname} to ${BACKEND_HOST}:${BACKEND_PORT}: ${err.message}`);
      if (!res.headersSent) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            status: 'NO TELEMETRY',
            error: `Backend at ${BACKEND_HOST}:${BACKEND_PORT} unreachable`,
            unverified: true,
          })
        );
      }
    });

    req.pipe(proxyReq);
    return;
  }

  // 8. Default fallback to Next.js
  nextHandle(req, res);
});

server.listen(UI_PORT, UI_HOST, () => {
  console.log(`[Phase 6 Web UI] Server listening at http://${UI_HOST}:${UI_PORT}`);
  console.log(`[Phase 6 Web UI] Proxying backend calls to http://${BACKEND_HOST}:${BACKEND_PORT}`);
  console.log(`[Phase 6 Web UI] Operational Trial invariants preserved. PID: ${process.pid}`);
});
