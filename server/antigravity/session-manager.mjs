// Durable record of every Antigravity session My Office started (CLI or ACP). A server restart cannot re-attach to a
// child process, so anything that was running is marked "interrupted"; it can be continued with resumeSession.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX_SESSIONS = 200, MAX_EVENTS = 400;
export const ACTIVE = new Set(['starting', 'running']);

export function createSessionManager({ file, now = Date.now } = {}) {
  const sessions = new Map();
  let timer = null;

  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const s of saved.sessions || []) {
      if (ACTIVE.has(s.status)) Object.assign(s, { status: 'interrupted', pid: null, error: s.error || 'My Office restarted while this session was running.', updatedAt: now() });
      sessions.set(s.id, s);
    }
  } catch { /* first run */ }

  function flush() {
    clearTimeout(timer); timer = null;
    if (!file) return;
    const list = [...sessions.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_SESSIONS);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, sessions: list }, null, 1));
    fs.renameSync(tmp, file);
  }
  const persist = () => { if (!timer) { timer = setTimeout(flush, 250); timer.unref?.(); } };

  return {
    create(fields) {
      const s = { id: `agy_${crypto.randomUUID()}`, status: 'starting', createdAt: now(), updatedAt: now(), endedAt: null, turns: [], events: [], filesChanged: [], error: null, ...fields };
      sessions.set(s.id, s); persist(); return s;
    },
    get: (id) => sessions.get(id) || null,
    update(id, patch) { const s = sessions.get(id); if (!s) return null; Object.assign(s, patch, { updatedAt: now() }); persist(); return s; },
    event(id, e) {
      const s = sessions.get(id); if (!s) return null;
      s.events.push({ ts: now(), ...e });
      if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
      s.updatedAt = now(); persist(); return s;
    },
    list({ limit = 50, status = null } = {}) {
      return [...sessions.values()].filter((s) => !status || s.status === status).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
    },
    // a running session already owns this worktree (App and CLI must never write the same tree at once)
    busyWorktree: (worktreePath) => [...sessions.values()].find((s) => ACTIVE.has(s.status) && s.workspace?.worktreePath === worktreePath) || null,
    flush,
  };
}

// Strips the bulky parts for list views.
export const brief = (s) => s && ({
  id: s.id, profile: s.profile, status: s.status, title: s.title, owner: s.owner, createdAt: s.createdAt, updatedAt: s.updatedAt, endedAt: s.endedAt,
  conversationId: s.conversationId || null, acpSessionId: s.acpSessionId || null, workspace: s.workspace, remote: s.remote || null,
  turns: s.turns.length, lastResponse: (s.turns.at(-1)?.response || '').slice(0, 400), filesChanged: s.filesChanged.length, error: s.error,
});
