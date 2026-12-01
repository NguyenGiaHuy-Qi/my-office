// Unified Antigravity provider for My Office. Three execution profiles:
//   autonomous  agy -p --output-format stream-json --mode accept-edits          (one-shot, resumable by conversation id)
//   supervised  same, plus --remote-control and a per-run --log-file           (App can attach only if Remote Control is on)
//   acp         a managed `agy acp` process per session (stateful, multi-turn, permission callbacks)
// Every session runs in its own My Office git worktree; the caller's checkout is never written to.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { buildPrintArgs, runAgy, runShort, resolveAgyBinary, MODES } from './cli-adapter.mjs';
import { createAcpClient } from './acp-client.mjs';
import { createAccumulator, normalizeAcpUpdate, parseRemoteControlLog, parseRemoteControlStatus, outsidePaths } from './output-parser.mjs';
import { createSessionManager, brief, ACTIVE } from './session-manager.mjs';
import { createPermissionManager } from './permission-manager.mjs';
import { createHealthCheck, detectApp } from './health-check.mjs';

export const PROFILES = {
  autonomous: { transport: 'cli', mode: 'accept-edits', remoteControl: false, label: 'Autonomous CLI' },
  supervised: { transport: 'cli', mode: 'accept-edits', remoteControl: true, label: 'Supervised CLI + App Remote Control' },
  acp: { transport: 'acp', label: 'Stateful ACP' },
};

const MAX_DIFF = 200_000;
// Verified on agy 1.5.18: print mode auto-denies tools needing the "command" permission (no prompt possible).
const HEADLESS_NOTE = 'My Office headless session: shell/terminal commands are auto-denied here. Use your file read, search, write and edit tools only; do not run commands, installs or tests. Do not read, list or search anything outside the workspace root, including global skills, rules or config folders; such access is denied and ends your turn. End with a short summary of what you changed.';
const clip = (s, n) => String(s || '').slice(0, n);
// Observed live: with long paths the model sometimes drops path segments and writes outside the worktree.
const workspaceNote = (s) => `Your workspace root is exactly: ${s.workspace.workingDirectory}\nCreate and edit files only inside it, and prefer paths relative to it (for example src/file.js).`;
const fail = (message, code) => Object.assign(new Error(message), { code });
const defaultGit = (args, cwd) => new Promise((resolve, reject) => {
  execFile('git', args, { cwd, windowsHide: true, timeout: 30_000, maxBuffer: 16 << 20 }, (e, out) => (e ? reject(e) : resolve(String(out))));
});

export function createAntigravityProvider({
  dataDir, worktrees, bin = resolveAgyBinary(), spawnImpl = spawn, run = runShort, git = defaultGit, app = detectApp,
  sessions = createSessionManager({ file: dataDir ? path.join(dataDir, 'antigravity', 'sessions.json') : null }),
  permissions = null, health = null, onEvent = () => {}, now = Date.now, acpIdleMs = 15 * 60_000,
} = {}) {
  const perms = permissions || createPermissionManager({ onChange: (p) => onEvent({ type: 'permission', permission: p }) });
  const hc = health || createHealthCheck({ bin, run, app });
  const cliRuns = new Map(), acpClients = new Map(), turnAcc = new Map(), turnDone = new Map(), idleTimers = new Map(), replaying = new Set();
  const logDir = dataDir ? path.join(dataDir, 'antigravity', 'logs') : null;
  const emit = (type, s, extra = {}) => onEvent({ type, sessionId: s.id, status: s.status, ...extra });
  const requireBin = () => { if (!bin) throw fail('Antigravity CLI (agy) was not found.', 'noCli'); };
  const getOr404 = (id) => { const s = sessions.get(id); if (!s) throw fail(`Session not found: ${id}`, 'notFound'); return s; };

  async function prepareWorkspace({ dir, owner, seedInputs }) {
    const d = path.resolve(String(dir || ''));
    if (!dir || !fs.existsSync(d) || !fs.statSync(d).isDirectory()) throw fail('Task folder does not exist.', 'invalidDir');
    const wt = await worktrees.create(d, owner);
    if (seedInputs?.length) {
      try { await worktrees.seed(wt.worktreePath, wt.workingDirectory, seedInputs); } catch (e) { worktrees.release(wt.worktreePath, wt.owner); throw e; }
    }
    return wt;
  }

  // Changes inside the task worktree only (never the main checkout). `add -N` makes new files visible to `git diff`.
  async function fileChanges(ws, { withDiff = false } = {}) {
    if (!ws?.worktreePath || ws.worktreePath === ws.repoRoot || !fs.existsSync(ws.worktreePath)) return { files: [], diffStat: '', diff: '', available: false };
    const status = await git(['status', '--porcelain=v1', '-uall'], ws.worktreePath);
    const files = status.split(/\r?\n/).filter(Boolean).map((l) => ({ status: l.slice(0, 2).trim() || 'M', path: l.slice(3).replace(/^"|"$/g, '') }));
    if (files.some((f) => f.status === '??')) await git(['add', '-N', '--', '.'], ws.worktreePath).catch(() => {});
    const diffStat = files.length ? (await git(['diff', '--stat', 'HEAD'], ws.worktreePath).catch(() => '')).trim() : '';
    const diff = withDiff && files.length ? clip(await git(['diff', 'HEAD'], ws.worktreePath).catch(() => ''), MAX_DIFF) : '';
    return { files, diffStat, diff, available: true };
  }

  function guardWorkspace(s) {
    const busy = sessions.busyWorktree(s.workspace?.worktreePath);
    if (busy && busy.id !== s.id) throw fail(`Worktree is in use by session ${busy.id}.`, 'worktreeBusy');
    if (!s.workspace?.worktreePath || !fs.existsSync(s.workspace.worktreePath)) throw fail('Session worktree no longer exists.', 'worktreeMissing');
  }

  function startTurn(s, prompt) {
    const turn = { n: s.turns.length + 1, prompt: clip(prompt, 4000), startedAt: now(), endedAt: null, status: 'running', response: '', usage: null };
    s.turns.push(turn);
    sessions.update(s.id, { status: 'running', error: null, endedAt: null });
    emit('started', s, { turn: turn.n });
    return turn;
  }

  async function finishTurn(s, turn, { status, error = null, extra = {} }) {
    const sum = turnAcc.get(s.id)?.summary() || {};
    turnAcc.delete(s.id);
    // Agents report success too easily: verify the turn against what actually happened.
    const escaped = outsidePaths(s.workspace?.worktreePath, sum.filesTouched || []);
    const empty = !String(sum.response || '').trim() && !(sum.filesTouched || []).length;
    const denied = (sum.deniedActions || []).length || /auto-denied/.test(s.stderrTail || '');
    if (status === 'completed' && escaped.length) {
      status = 'failed';
      error = `Antigravity wrote outside its worktree (not removed, check them): ${escaped.join(', ')}`;
    } else if (status === 'completed' && empty && (denied || sum.failedTools)) {
      status = 'failed';
      error = denied ? `Antigravity produced nothing: headless mode auto-denied ${sum.deniedActions.join(', ') || 'a tool'}. Use the ACP profile to approve commands, or ask for file edits only.`
        : `Antigravity produced nothing: ${sum.failedTools} tool call(s) failed.`;
    }
    extra = { ...extra, outsideWrites: escaped, deniedActions: sum.deniedActions || [], failedTools: sum.failedTools || 0 };
    Object.assign(turn, { endedAt: now(), status, response: sum.response || '', usage: sum.usage || extra.usage || null, tools: sum.tools || [], toolCalls: sum.toolCalls || 0, filesTouched: sum.filesTouched || [], ...extra });
    const changes = await fileChanges(s.workspace).catch((e) => ({ files: [], diffStat: '', error: e.message }));
    const idle = PROFILES[s.profile].transport === 'acp' && status === 'completed';
    sessions.update(s.id, {
      status: idle ? 'idle' : status, pid: idle ? s.pid : null, endedAt: now(), error,
      conversationId: sum.conversationId || s.conversationId || null, filesChanged: changes.files, diffStat: changes.diffStat,
    });
    emit('ended', s, { turn: turn.n });
    if (idle) armIdle(s);
    return s;
  }

  function readRemote(s, logFile) {
    let text = '';
    try { text = fs.readFileSync(logFile, 'utf8').slice(-200_000); } catch { return; }
    const rc = parseRemoteControlLog(text);
    const changed = s.remote?.state !== rc.state || s.remote?.reason !== rc.reason;
    sessions.update(s.id, { remote: { requested: true, logFile, ...rc, checkedAt: now() } });
    if (changed) emit('remote', s, { remote: s.remote });
  }

  function runCliTurn(s, prompt) {
    const profile = PROFILES[s.profile];
    const logFile = profile.remoteControl && logDir ? path.join(logDir, `${s.id}-${s.turns.length + 1}.log`) : null;
    if (logFile) fs.mkdirSync(logDir, { recursive: true });
    const args = buildPrintArgs({ prompt: `${HEADLESS_NOTE}\n${workspaceNote(s)}\n\n${prompt}`, mode: s.mode || profile.mode, conversationId: s.conversationId, model: s.model, remoteControl: profile.remoteControl, logFile });
    const turn = startTurn(s, prompt);
    const acc = createAccumulator();
    turnAcc.set(s.id, acc);
    let stderrTail = '';
    const h = runAgy(bin, args, {
      cwd: s.workspace.workingDirectory, timeoutMs: s.timeoutMs, spawnImpl,
      onEvent: (e) => {
        acc.push(e);
        if (e.type === 'init') {
          if (e.conversationId && !s.conversationId) sessions.update(s.id, { conversationId: e.conversationId });
          turn.model = e.model || turn.model || null;
        }
        sessions.event(s.id, e); emit('event', s, { event: e });
      },
      onStderr: (t) => { stderrTail = (stderrTail + t).slice(-8000); },
    });
    cliRuns.set(s.id, h);
    sessions.update(s.id, { pid: h.pid || null });
    const rcTimer = logFile ? setInterval(() => readRemote(s, logFile), 3000) : null;
    rcTimer?.unref?.();
    return h.done.then((r) => {
      clearInterval(rcTimer);
      if (logFile) readRemote(s, logFile);
      cliRuns.delete(s.id);
      const ok = acc.summary().ok;
      const status = r.cancelled ? 'cancelled' : r.timedOut ? 'timeout' : r.code === 0 && ok !== false ? 'completed' : 'failed';
      sessions.update(s.id, { stderrTail: clip(r.stderr || stderrTail, 8000) });
      const error = status === 'completed' ? null : status === 'cancelled' ? 'Cancelled by operator' : status === 'timeout' ? `Timed out after ${s.timeoutMs} ms` : clip(r.error || (r.stderr || '').trim().split(/\r?\n/).slice(-3).join(' ') || `agy exited with code ${r.code}`, 500);
      return finishTurn(s, turn, { status, error, extra: { exitCode: r.code } });
    });
  }

  function armIdle(s) {
    clearTimeout(idleTimers.get(s.id));
    const t = setTimeout(() => { const c = acpClients.get(s.id); if (c && sessions.get(s.id)?.status === 'idle') c.close(); }, acpIdleMs);
    t.unref?.();
    idleTimers.set(s.id, t);
  }

  async function ensureAcp(s) {
    const live = acpClients.get(s.id);
    if (live?.alive) return live;
    const cwd = s.workspace.workingDirectory;
    let stderrTail = '';
    const c = createAcpClient({
      bin, cwd, spawnImpl,
      onUpdate: (p) => {
        if (replaying.has(s.id) || (s.acpSessionId && p?.sessionId !== s.acpSessionId)) return;
        const e = normalizeAcpUpdate(p?.update);
        turnAcc.get(s.id)?.push(e);
        if (e.type !== 'usage') sessions.event(s.id, e);
        emit('event', s, { event: e });
      },
      onRequestPermission: (params) => perms.request({ sessionId: s.id, workspace: s.workspace.worktreePath, params }),
      onStderr: (t) => { stderrTail = (stderrTail + t).slice(-8000); },
      onExit: ({ code, error }) => {
        if (acpClients.get(s.id) === c) acpClients.delete(s.id);
        perms.rejectSession(s.id);
        const cur = sessions.get(s.id);
        if (!cur) return;
        sessions.update(s.id, { acpAlive: false, pid: null, stderrTail: clip(stderrTail, 8000) });
        emit('acp-exit', cur, { code, error });
      },
    });
    c.start();
    acpClients.set(s.id, c);
    const init = await c.initialize();
    if (s.acpSessionId) {
      if (!init?.agentCapabilities?.loadSession) throw fail('This Antigravity ACP server cannot load sessions.', 'noLoad');
      replaying.add(s.id);
      try { await c.loadSession(s.acpSessionId, cwd); } finally { replaying.delete(s.id); }
      sessions.event(s.id, { type: 'step', stepType: 'session_loaded' });
    } else {
      const r = await c.newSession(cwd);
      if (!r?.sessionId) throw fail('ACP session/new returned no sessionId.', 'acpNoSession');
      sessions.update(s.id, { acpSessionId: r.sessionId });
    }
    sessions.update(s.id, { acpAlive: true, pid: c.pid, agentInfo: init?.agentInfo || null, protocolVersion: init?.protocolVersion ?? null });
    return c;
  }

  async function runAcpTurn(s, prompt) {
    const turn = startTurn(s, prompt);
    clearTimeout(idleTimers.get(s.id));
    turnAcc.set(s.id, createAccumulator());
    try {
      const c = await ensureAcp(s);
      const r = await c.prompt(s.acpSessionId, `${workspaceNote(s)}\n\n${prompt}`, { timeoutMs: s.timeoutMs });
      const status = r?.stopReason === 'cancelled' ? 'cancelled' : r?.stopReason === 'refusal' ? 'failed' : 'completed';
      return await finishTurn(s, turn, { status, error: status === 'failed' ? 'Agent refused the prompt' : status === 'cancelled' ? 'Cancelled by operator' : null, extra: { stopReason: r?.stopReason || null, usage: r?.usage || null } });
    } catch (e) {
      const status = e.code === 'acpTimeout' ? 'timeout' : 'failed';
      if (status === 'timeout') { const c = acpClients.get(s.id); c?.cancel(s.acpSessionId); setTimeout(() => c?.close(), 5000).unref?.(); }
      return finishTurn(s, turn, { status, error: clip(e.message, 500) });
    }
  }

  function launch(s, prompt) {
    const p = (PROFILES[s.profile].transport === 'acp' ? runAcpTurn(s, prompt) : runCliTurn(s, prompt))
      .catch((e) => { sessions.update(s.id, { status: 'failed', error: clip(e.message, 500), pid: null, endedAt: now() }); emit('ended', s); return s; })
      .finally(() => { if (turnDone.get(s.id) === p) turnDone.delete(s.id); });
    turnDone.set(s.id, p);
    return p;
  }

  function newRecord({ profile, mode, model, title, owner, timeoutMs, workspace, source, prompt }) {
    return sessions.create({
      profile, mode: mode || null, model: model || null, title: clip(title || prompt || PROFILES[profile].label, 120), owner, source: source || 'api',
      timeoutMs: Math.min(Math.max(Number(timeoutMs) || 30 * 60_000, 30_000), 4 * 60 * 60_000), workspace,
      remote: PROFILES[profile].remoteControl ? { requested: true, state: 'pending' } : null,
    });
  }

  function validate({ profile, mode }) {
    if (!PROFILES[profile]) throw fail(`Unknown execution profile: ${profile}`, 'badProfile');
    if (mode && !MODES.has(mode)) throw fail(`Unsupported mode: ${mode}`, 'badMode');
    if (mode && PROFILES[profile].transport === 'acp') throw fail('Mode is chosen by the ACP agent policy, not per prompt.', 'badMode');
  }

  return {
    profiles: PROFILES,
    permissions: perms,
    detect: () => ({ available: !!bin, bin, profiles: Object.keys(PROFILES) }),
    healthCheck: (opts) => hc.check(opts),

    async executeTask({ prompt, dir, profile = 'autonomous', mode = null, model = null, timeoutMs, owner, title, seedInputs = [], source, wait = false } = {}) {
      requireBin(); validate({ profile, mode });
      if (!String(prompt || '').trim()) throw fail('Prompt is required.', 'noPrompt');
      const own = owner || `office:${crypto.randomUUID()}`;
      const workspace = await prepareWorkspace({ dir, owner: own, seedInputs });
      const s = newRecord({ profile, mode, model, title, owner: own, timeoutMs, workspace, source, prompt });
      const p = launch(s, prompt);
      if (wait) await p;
      return s;
    },

    async createSession({ dir, profile = 'acp', mode = null, model = null, owner, title, timeoutMs, source } = {}) {
      requireBin(); validate({ profile, mode });
      const own = owner || `office:${crypto.randomUUID()}`;
      const workspace = await prepareWorkspace({ dir, owner: own });
      const s = newRecord({ profile, mode, model, title, owner: own, timeoutMs, workspace, source });
      sessions.update(s.id, { status: 'idle' });
      if (PROFILES[profile].transport === 'acp') {
        try { await ensureAcp(s); armIdle(s); } catch (e) { sessions.update(s.id, { status: 'failed', error: clip(e.message, 500) }); }
      }
      return s;
    },

    async resumeSession(id, { prompt, wait = false } = {}) {
      requireBin();
      const s = getOr404(id);
      if (ACTIVE.has(s.status)) throw fail('Session is already running.', 'busy');
      if (s.status === 'closed') throw fail('Session is closed.', 'closed');
      if (!String(prompt || '').trim()) throw fail('Prompt is required.', 'noPrompt');
      guardWorkspace(s);
      if (PROFILES[s.profile].transport === 'cli' && !s.conversationId && s.turns.length) throw fail('No Antigravity conversation id was captured for this session; it cannot be continued.', 'noConversation');
      const p = launch(s, prompt);
      if (wait) await p;
      return s;
    },

    cancelTask(id) {
      const s = getOr404(id);
      const h = cliRuns.get(id);
      if (h) return h.cancel();
      const c = acpClients.get(id);
      if (c && s.status === 'running') {
        c.cancel(s.acpSessionId);
        setTimeout(() => { if (sessions.get(id)?.status === 'running') c.close(); }, 10_000).unref?.();
        return true;
      }
      return false;
    },

    closeSession(id) {
      const s = getOr404(id);
      if (ACTIVE.has(s.status)) throw fail('Cancel the running turn before closing.', 'busy');
      acpClients.get(id)?.close();
      clearTimeout(idleTimers.get(id));
      worktrees.release?.(s.workspace?.worktreePath, s.owner);
      sessions.update(id, { status: 'closed', acpAlive: false, pid: null });
      emit('closed', s);
      return brief(s);
    },

    whenDone: (id) => turnDone.get(id) || Promise.resolve(sessions.get(id)),
    getTaskStatus: (id) => brief(getOr404(id)),
    getSession: (id) => getOr404(id),
    listSessions: (opts) => sessions.list(opts).map(brief),
    getTaskOutput(id) {
      const s = getOr404(id);
      const last = s.turns.at(-1) || null;
      return { id, status: s.status, conversationId: s.conversationId || null, acpSessionId: s.acpSessionId || null, response: last?.response || '', usage: last?.usage || null, turns: s.turns };
    },
    async getFileChanges(id) {
      const s = getOr404(id);
      return { id, workspace: s.workspace, ...(await fileChanges(s.workspace, { withDiff: true })) };
    },
    collectLogs(id, { limit = 200 } = {}) {
      const s = getOr404(id);
      const rcLog = s.remote?.logFile ? (() => { try { return fs.readFileSync(s.remote.logFile, 'utf8').slice(-20_000); } catch { return ''; } })() : '';
      return { id, events: s.events.slice(-limit), stderrTail: s.stderrTail || '', remoteControlLog: rcLog };
    },

    async remoteControlStatus() {
      requireBin();
      const r = await run(bin, ['remote-control', 'status'], { timeoutMs: 15_000 });
      return parseRemoteControlStatus(r.stdout || r.stderr);
    },
    // Registers a background daemon on this machine: only with explicit operator approval.
    async remoteControlStart({ approved = false, name = null, sessionScoped = true } = {}) {
      requireBin();
      if (approved !== true) throw fail('Starting the Remote Control daemon needs explicit approval (approved: true).', 'approvalRequired');
      const args = ['remote-control', 'start'];
      if (sessionScoped) args.push('--session');
      if (name) { if (!/^[\w.-]{1,60}$/.test(name)) throw fail('Invalid instance name.', 'badName'); args.push('--name', name); }
      const r = await run(bin, args, { timeoutMs: 60_000 });
      hc.invalidate();
      return { ok: r.code === 0, output: clip(r.stdout || r.stderr, 2000), status: await this.remoteControlStatus() };
    },
    async remoteControlStop({ approved = false } = {}) {
      requireBin();
      if (approved !== true) throw fail('Stopping the Remote Control daemon needs explicit approval (approved: true).', 'approvalRequired');
      const r = await run(bin, ['remote-control', 'stop'], { timeoutMs: 60_000 });
      hc.invalidate();
      return { ok: r.code === 0, output: clip(r.stdout || r.stderr, 2000), status: await this.remoteControlStatus() };
    },
    async openApp() {
      const a = await app();
      if (!a.installed) throw fail('Antigravity App is not installed.', 'noApp');
      if (!a.running) spawnImpl(a.path, [], { detached: true, stdio: 'ignore', windowsHide: false }).unref?.();
      return { opened: !a.running, alreadyRunning: a.running, path: a.path };
    },
    shutdown() { for (const c of acpClients.values()) c.close(); for (const h of cliRuns.values()) h.cancel(); sessions.flush(); },
  };
}
