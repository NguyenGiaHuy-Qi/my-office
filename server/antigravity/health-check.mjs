// What is really there: CLI binary + version, login, Remote Control daemon, desktop App, ACP. Each answer carries the
// evidence it was based on; nothing is inferred from configuration files alone.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { runShort } from './cli-adapter.mjs';
import { parseRemoteControlStatus } from './output-parser.mjs';

const execText = (cmd, args, timeout = 8000) => new Promise((resolve) => {
  execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 1 << 20 }, (error, stdout) => resolve(error ? '' : String(stdout || '')));
});

export function appPaths({ env = process.env } = {}) {
  const local = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const dir = path.join(local, 'Programs', 'antigravity');
  return { dir, exe: path.join(dir, process.platform === 'win32' ? 'Antigravity.exe' : 'antigravity'), versionFile: path.join(dir, 'version') };
}

export async function detectApp({ exec = execText, exists = fs.existsSync, readFile = fs.readFileSync, env = process.env } = {}) {
  const p = appPaths({ env });
  const installed = exists(p.exe);
  let version = null;
  try { version = String(readFile(p.versionFile, 'utf8')).trim() || null; } catch { /* no version file */ }
  let running = false, protocolHandler = null;
  if (process.platform === 'win32') {
    running = /Antigravity\.exe/i.test(await exec('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH']));
    const reg = await exec('reg', ['query', 'HKCU\\Software\\Classes\\antigravity\\shell\\open\\command', '/ve']);
    protocolHandler = reg.match(/REG_SZ\s+(.+)/)?.[1]?.trim() || null;
  }
  return { installed, path: installed ? p.exe : null, version, running, protocolHandler };
}

export function createHealthCheck({ bin, run = runShort, app = detectApp, ttlMs = 60_000, now = Date.now } = {}) {
  let cache = null;
  async function check({ fresh = false } = {}) {
    if (!fresh && cache && now() - cache.checkedAt < ttlMs) return cache;
    const cli = { found: !!bin, path: bin, version: null, error: null };
    let auth = { authenticated: false, models: 0, error: 'CLI not found' };
    let remoteControl = { daemon: 'unknown', registered: false, running: false, instanceName: null, raw: '' };
    if (bin) {
      const [v, m, rc] = await Promise.all([run(bin, ['--version'], { timeoutMs: 15_000 }), run(bin, ['models'], { timeoutMs: 45_000 }), run(bin, ['remote-control', 'status'], { timeoutMs: 15_000 })]);
      cli.version = v.code === 0 ? v.stdout.trim().split(/\s+/).pop() : null;
      cli.error = v.code === 0 ? null : (v.error || v.stderr).slice(0, 300);
      const models = m.stdout.split(/\r?\n/).filter((l) => l.includes('\t')).map((l) => l.split('\t')[0]);
      auth = { authenticated: m.code === 0 && models.length > 0, models: models.length, modelIds: models, error: m.code === 0 ? null : (m.stderr || m.error || '').slice(0, 300) };
      remoteControl = parseRemoteControlStatus(rc.stdout || rc.stderr);
    }
    const desktop = await app();
    cache = {
      checkedAt: now(),
      healthy: !!(cli.version && auth.authenticated),
      cli, auth, remoteControl, app: desktop,
      acp: { available: !!cli.version, note: 'agy acp (JSON-RPC over stdio); verified per session on initialize' },
      profiles: {
        autonomous: !!(cli.version && auth.authenticated),
        acp: !!(cli.version && auth.authenticated),
        supervised: !!(cli.version && auth.authenticated),
      },
    };
    return cache;
  }
  return { check, invalidate: () => { cache = null; } };
}
