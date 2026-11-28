// Agent Client Protocol client for `agy acp` (JSON-RPC 2.0, one JSON message per line over stdio).
// Not MCP: here My Office is the *client* driving an agent session; the agent calls back for permissions.
// Verified against Antigravity ACP Server 1.5.18: initialize, session/new, session/load, session/prompt, session/update,
// session/cancel (notification), session/request_permission (agent -> client request).
import { spawn } from 'node:child_process';
import { killProcessTree } from '../orchestration/adapters/base-agent-adapter.mjs';
import { assertNoBypass } from './cli-adapter.mjs';

export function createAcpClient({ bin, cwd, args = [], spawnImpl = spawn, onUpdate = () => {}, onRequestPermission = async () => ({ outcome: { outcome: 'cancelled' } }), onExit = () => {}, onStderr = () => {} } = {}) {
  assertNoBypass(args);
  let child = null, buf = '', seq = 0, exited = false, agentInfo = null, capabilities = null;
  const pending = new Map();

  const write = (msg) => { if (!exited && child?.stdin.writable) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n'); };

  async function onAgentRequest(m) {
    try {
      if (m.method === 'session/request_permission') return write({ id: m.id, result: await onRequestPermission(m.params) });
      // fs/* and terminal/* were not advertised in clientCapabilities, so the agent must not call them
      write({ id: m.id, error: { code: -32601, message: `Method not supported by My Office client: ${m.method}` } });
    } catch (e) { write({ id: m.id, error: { code: -32603, message: e.message } }); }
  }

  function onLine(l) {
    if (!l.trim()) return;
    let m; try { m = JSON.parse(l); } catch { return; }
    if (m.method && m.id != null) return void onAgentRequest(m);
    if (m.method) { if (m.method === 'session/update') onUpdate(m.params); return; }
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id); clearTimeout(p.timer);
    m.error ? p.reject(Object.assign(new Error(m.error.message || 'ACP error'), { code: m.error.code, data: m.error.data })) : p.resolve(m.result);
  }

  function start() {
    child = spawnImpl(bin, ['acp', ...args], { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env } });
    child.stdout.on('data', (c) => { buf += c.toString('utf8'); const parts = buf.split('\n'); buf = parts.pop(); parts.forEach(onLine); });
    child.stderr.on('data', (c) => onStderr(c.toString('utf8')));
    const end = (code, error) => {
      if (exited) return; exited = true;
      for (const [, p] of pending) { clearTimeout(p.timer); p.reject(Object.assign(new Error(error || `ACP process exited (${code})`), { code: 'acpExited' })); }
      pending.clear();
      onExit({ code, error });
    };
    child.on('error', (e) => end(-1, e.message));
    child.on('close', (code) => end(code));
    return child.pid;
  }

  function request(method, params, { timeoutMs = 60_000 } = {}) {
    if (exited || !child) return Promise.reject(Object.assign(new Error('ACP process is not running'), { code: 'acpExited' }));
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = timeoutMs > 0 ? setTimeout(() => { pending.delete(id); reject(Object.assign(new Error(`${method} timed out`), { code: 'acpTimeout' })); }, timeoutMs) : null;
      timer?.unref?.();
      pending.set(id, { resolve, reject, timer });
      write({ id, method, params });
    });
  }

  return {
    start,
    get pid() { return child?.pid || null; },
    get alive() { return !!child && !exited; },
    get agentInfo() { return agentInfo; },
    get capabilities() { return capabilities; },
    async initialize() {
      const r = await request('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } }, { timeoutMs: 30_000 });
      agentInfo = r?.agentInfo || null; capabilities = r?.agentCapabilities || null;
      return r;
    },
    newSession: (dir) => request('session/new', { cwd: dir, mcpServers: [] }, { timeoutMs: 60_000 }),
    loadSession: (sessionId, dir) => request('session/load', { sessionId, cwd: dir, mcpServers: [] }, { timeoutMs: 120_000 }),
    prompt: (sessionId, text, { timeoutMs = 30 * 60_000 } = {}) => request('session/prompt', { sessionId, prompt: [{ type: 'text', text: String(text) }] }, { timeoutMs }),
    cancel: (sessionId) => write({ method: 'session/cancel', params: { sessionId } }),
    close() { if (child && !exited) killProcessTree(child.pid); },
  };
}
