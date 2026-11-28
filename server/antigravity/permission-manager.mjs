// Answers ACP `session/request_permission` requests. Only read/edit/search tools whose every path stays inside the
// session's owned worktree are allowed automatically; everything else (shell, delete, move, fetch, unknown, or any
// path outside) waits for a human decision and is rejected when nobody answers in time.
import crypto from 'node:crypto';
import path from 'node:path';

const AUTO_KINDS = new Set(['read', 'edit', 'search']);

const inside = (base, target) => {
  const b = path.resolve(base), t = path.resolve(base, String(target).replace(/^\/([A-Za-z]:[\\/])/, '$1'));
  const cmp = process.platform === 'win32' ? [b.toLowerCase(), t.toLowerCase()] : [b, t];
  return cmp[1] === cmp[0] || cmp[1].startsWith(cmp[0] + path.sep);
};

export function classify(params, workspace) {
  const call = params?.toolCall || {};
  const kind = String(call.kind || 'other');
  const paths = (call.locations || []).map((l) => l?.path).filter(Boolean);
  if (!workspace) return { decision: 'ask', reason: 'Session has no owned workspace' };
  if (!AUTO_KINDS.has(kind)) return { decision: 'ask', reason: `Tool kind "${kind}" needs human approval` };
  if (kind === 'edit' && !paths.length) return { decision: 'ask', reason: 'Edit without file locations' };
  const outside = paths.find((p) => !inside(workspace, p));
  if (outside) return { decision: 'ask', reason: `Path outside the task worktree: ${outside}` };
  return { decision: 'allow', reason: `${kind} inside the task worktree` };
}

export function outcomeFor(params, decision) {
  const options = params?.options || [];
  const want = decision === 'allow' ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always'];
  const opt = want.map((k) => options.find((o) => o.kind === k)).find(Boolean);
  return opt ? { outcome: { outcome: 'selected', optionId: opt.optionId } } : { outcome: { outcome: 'cancelled' } };
}

export function createPermissionManager({ timeoutMs = 5 * 60_000, onChange = () => {} } = {}) {
  const pending = new Map();
  const history = [];
  const record = (entry) => { history.unshift(entry); history.length = Math.min(history.length, 200); onChange(entry); };

  function request({ sessionId, workspace, params }) {
    const { decision, reason } = classify(params, workspace);
    const base = { sessionId, tool: params?.toolCall?.title || params?.toolCall?.kind || 'tool', kind: params?.toolCall?.kind || 'other', paths: (params?.toolCall?.locations || []).map((l) => l?.path).filter(Boolean), reason, at: Date.now() };
    if (decision === 'allow') { record({ ...base, id: crypto.randomUUID(), decision: 'allow', by: 'policy' }); return Promise.resolve(outcomeFor(params, 'allow')); }
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish('reject', 'timeout'), timeoutMs);
      function finish(d, by) {
        if (!pending.has(id)) return false;
        clearTimeout(timer); pending.delete(id);
        record({ ...base, id, decision: d, by });
        resolve(outcomeFor(params, d));
        return true;
      }
      pending.set(id, { ...base, id, finish });
      onChange({ ...base, id, decision: 'pending' });
    });
  }

  return {
    request,
    respond(id, decision) {
      const p = pending.get(id);
      if (!p) return false;
      return p.finish(decision === 'allow' ? 'allow' : 'reject', 'human');
    },
    rejectSession(sessionId) { for (const p of [...pending.values()]) if (p.sessionId === sessionId) p.finish('reject', 'sessionEnded'); },
    listPending: () => [...pending.values()].map(({ finish, ...p }) => p),
    history: () => history.slice(),
  };
}
