import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { promisify } from 'node:util';

if (process.env.OFFICE_LIVE_CLI !== '1') {
  const BLOCKED = new Set(['codex', 'claude', 'agy', 'antigravity']);
  const LAUNCHERS = new Set(['cmd', 'sh', 'bash', 'powershell', 'pwsh', 'node']);
  const SHELLS = new Set(['cmd', 'sh', 'bash', 'powershell', 'pwsh']);
  const tokenize = (s) => (s.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((t) => t.replace(/^["']|["']$/g, ''));
  const base = (p) => {
    const raw = p instanceof URL ? p.href : p;
    if (typeof raw !== 'string' || !raw) return '';
    return raw.trim().replace(/^["']|["']$/g, '').split(/[\\/]/).pop().toLowerCase().replace(/\.(cmd|bat|exe|ps1|js|mjs|cjs)$/, '');
  };
  const findBlocked = (prog, args) => {
    const head = base(prog);
    if (BLOCKED.has(head)) return head;
    if (!LAUNCHERS.has(head) || !Array.isArray(args)) return null;
    for (const a of args.slice(0, 4)) {
      const name = base(a);
      if (BLOCKED.has(name)) return name;
      if (SHELLS.has(head) && typeof a === 'string' && /\s/.test(a)) {
        const first = base(tokenize(a)[0]);
        if (BLOCKED.has(first)) return first;
      }
    }
    return null;
  };
  const guard = (prog, args) => {
    const hit = findBlocked(prog, args);
    if (!hit) return;
    const err = new Error(`provider CLI refused in tests: ${hit} (set OFFICE_LIVE_CLI=1 to allow)`);
    err.code = 'ENOENT';
    throw err;
  };
  const wrap = (name, getProgArgs) => {
    const orig = cp[name];
    const fn = (...a) => { guard(...getProgArgs(a)); return orig(...a); };
    if (orig[promisify.custom]) {
      fn[promisify.custom] = (...a) => {
        try { guard(...getProgArgs(a)); } catch (e) { return Promise.reject(e); }
        return orig[promisify.custom](...a);
      };
    }
    cp[name] = fn;
  };
  const progArgs = (a) => {
    const hasArgs = Array.isArray(a[1]);
    const opts = hasArgs ? a[2] : a[1];
    if (typeof a[0] === 'string' && opts?.shell && (!hasArgs || a[1].length === 0) && /\s/.test(a[0])) {
      const t = tokenize(a[0]);
      return [t[0], t.slice(1)];
    }
    return [a[0], hasArgs ? a[1] : []];
  };
  for (const n of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'fork']) wrap(n, progArgs);
  for (const n of ['exec', 'execSync']) wrap(n, (a) => { const t = typeof a[0] === 'string' ? tokenize(a[0]) : []; return [t[0], t.slice(1)]; });
  syncBuiltinESMExports();
}
