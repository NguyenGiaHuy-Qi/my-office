// Spawns the Antigravity CLI (agy) with flags verified against `agy --help` (1.5.16). No shell: agy.exe is a native
// binary, so the prompt travels as one argv entry and is never parsed by cmd.exe.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { killProcessTree, redactSecrets } from '../orchestration/adapters/base-agent-adapter.mjs';
import { parseLine } from './output-parser.mjs';

export const MODES = new Set(['accept-edits', 'auto', 'plan']);
export const OUTPUT_FORMATS = new Set(['text', 'json', 'stream-json']);
const MAX_PROMPT = 30_000; // Windows command lines cap near 32k chars
const TAIL = 64 * 1024;

export function resolveAgyBinary({ env = process.env, home = os.homedir(), exists = fs.existsSync } = {}) {
  const exe = process.platform === 'win32' ? 'agy.exe' : 'agy';
  const candidates = [env.AGY_BIN, path.join(home, '.gemini', 'bin', exe), ...String(env.PATH || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe))];
  return candidates.find((p) => p && exists(p)) || null;
}

export function assertNoBypass(args) {
  if (args.some((a) => /dangerously-skip-permissions/i.test(String(a)))) throw Object.assign(new Error('Permission bypass is not allowed from My Office.'), { code: 'bypassRefused' });
  return args;
}

export function buildPrintArgs({ prompt, outputFormat = 'stream-json', mode = 'accept-edits', conversationId = null, model = null, printTimeoutSec = 0, remoteControl = false, logFile = null } = {}) {
  const text = String(prompt || '');
  if (!text.trim()) throw Object.assign(new Error('Prompt is required.'), { code: 'noPrompt' });
  if (text.length > MAX_PROMPT) throw Object.assign(new Error(`Prompt is longer than ${MAX_PROMPT} characters.`), { code: 'promptTooLong' });
  if (!MODES.has(mode)) throw Object.assign(new Error(`Unsupported mode: ${mode}`), { code: 'badMode' });
  if (!OUTPUT_FORMATS.has(outputFormat)) throw Object.assign(new Error(`Unsupported output format: ${outputFormat}`), { code: 'badFormat' });
  const args = ['-p', text, '--output-format', outputFormat, '--mode', mode];
  if (conversationId) {
    if (!/^[0-9a-f-]{8,64}$/i.test(conversationId)) throw Object.assign(new Error('Invalid conversation id.'), { code: 'badConversation' });
    args.push('--conversation', conversationId);
  }
  if (model) args.push('--model', String(model));
  if (printTimeoutSec > 0) args.push('--print-timeout', `${Math.round(printTimeoutSec)}s`);
  if (remoteControl) args.push('--remote-control');
  if (logFile) args.push('--log-file', logFile);
  return assertNoBypass(args);
}

// Long-running print run: streams parsed events, keeps bounded stdout/stderr tails, supports cancel + timeout.
export function runAgy(bin, args, { cwd, timeoutMs = 30 * 60_000, onEvent = () => {}, onStderr = () => {}, spawnImpl = spawn } = {}) {
  assertNoBypass(args);
  const child = spawnImpl(bin, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } });
  let stdout = '', stderr = '', line = '', timedOut = false, cancelled = false;
  const timer = setTimeout(() => { timedOut = true; killProcessTree(child.pid); }, timeoutMs);
  timer.unref?.();
  child.stdout.on('data', (c) => {
    const s = c.toString('utf8');
    stdout = (stdout + s).slice(-TAIL);
    line += s;
    const parts = line.split(/\r?\n/);
    line = parts.pop();
    for (const p of parts) { const e = parseLine(p); if (e) onEvent(e); }
  });
  child.stderr.on('data', (c) => { const s = redactSecrets(c.toString('utf8')); stderr = (stderr + s).slice(-TAIL); onStderr(s); });
  const done = new Promise((resolve) => {
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: -1, error: error.message, timedOut, cancelled, stdout, stderr }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (line.trim()) { const e = parseLine(line); if (e) onEvent(e); }
      resolve({ code, signal, timedOut, cancelled, stdout: redactSecrets(stdout), stderr });
    });
  });
  return {
    pid: child.pid,
    done,
    cancel() { if (cancelled) return false; cancelled = true; killProcessTree(child.pid); return true; },
  };
}

// Short management commands (--version, models, remote-control status|start|stop).
export function runShort(bin, args, { timeoutMs = 30_000, execImpl = execFile } = {}) {
  assertNoBypass(args);
  return new Promise((resolve) => {
    execImpl(bin, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 1 << 20 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === 'number' ? error.code : -1) : 0, stdout: String(stdout || ''), stderr: String(stderr || ''), error: error ? error.message : null });
    });
  });
}
