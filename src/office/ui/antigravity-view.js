// Antigravity Control Center: provider health, App / Remote Control state, sessions (live events, logs, file changes,
// cancel / continue / close), pending ACP permissions, and the Claude -> Antigravity -> Codex pipelines.
import { TOKEN } from '../net/live.js';
import { toast } from './activity.js';

let drawer = null, tab = 'overview', timer = null, openId = null;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = (ms) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--');
const $ = (id) => document.getElementById(id);
const pill = (ok, label) => `<span class="agy-pill ${ok === true ? 'is-ok' : ok === false ? 'is-bad' : 'is-warn'}">${esc(label)}</span>`;

async function api(path, body) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `/api/antigravity${path}${TOKEN ? `${sep}k=${encodeURIComponent(TOKEN)}` : ''}`;
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (!j.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
const act = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };

export const setup = setupAntigravityView;
export function setupAntigravityView() {
  drawer = $('dr-antigravity');
  const btn = $('btn-antigravity');
  if (!drawer) return;
  const setOpen = (open) => {
    drawer.hidden = !open;
    btn?.setAttribute('aria-pressed', String(open));
    clearInterval(timer); timer = null;
    if (open) { load(); timer = setInterval(load, 3000); }
  };
  btn?.addEventListener('click', () => setOpen(drawer.hidden));
  drawer.querySelector('[data-close]')?.addEventListener('click', () => setOpen(false));
  drawer.querySelectorAll('#agy-tabs [data-at]').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.at;
    drawer.querySelectorAll('#agy-tabs [data-at]').forEach((x) => { x.classList.toggle('is-active', x === b); x.setAttribute('aria-selected', String(x === b)); });
    drawer.querySelectorAll('.agy-pane').forEach((p) => { p.hidden = p.id !== `agy-pane-${tab}`; });
    load();
  }));
  $('agy-refresh')?.addEventListener('click', act(async () => { await renderHealth(true); }));
  $('agy-open-app')?.addEventListener('click', act(async () => { const r = await api('/app/open', {}); toast(r.alreadyRunning ? 'Antigravity App is already running' : 'Opening Antigravity App'); }));
  $('agy-rc-start')?.addEventListener('click', act(async () => {
    if (!confirm('Register and start the Antigravity Remote Control daemon on this computer (login-scoped)? It lets the Antigravity App reach CLI sessions on this machine.')) return;
    const r = await api('/remote-control/start', { approved: true, sessionScoped: true });
    toast(r.ok ? 'Remote Control daemon started' : `Remote Control: ${r.output}`); renderHealth(true);
  }));
  $('agy-rc-stop')?.addEventListener('click', act(async () => {
    if (!confirm('Stop and unregister the Remote Control daemon?')) return;
    const r = await api('/remote-control/stop', { approved: true });
    toast(r.ok ? 'Remote Control daemon stopped' : `Remote Control: ${r.output}`); renderHealth(true);
  }));
  $('agy-run-form')?.addEventListener('submit', act(async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target), profile = f.get('profile');
    const body = { dir: f.get('dir'), prompt: f.get('prompt'), profile, source: 'ui' };
    if (profile !== 'acp') body.mode = f.get('mode');
    let r;
    if (profile === 'acp') { r = await api('/sessions', { dir: body.dir, profile: 'acp', source: 'ui' }); await api(`/sessions/${r.session.id}/resume`, { prompt: body.prompt }); }
    else r = await api('/tasks', body);
    $('agy-run-msg').textContent = `Started ${r.session.id} in ${r.session.workspace?.worktreePath || ''}`;
    openId = r.session.id;
  }));
  $('agy-pipe-form')?.addEventListener('submit', act(async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const r = await api('/pipelines', { dir: f.get('dir'), masterTask: f.get('masterTask'), testCommand: f.get('testCommand') || null });
    $('agy-pipe-msg').textContent = `Pipeline ${r.pipeline.id} started`;
    load();
  }));
  drawer.addEventListener('click', act(async (ev) => {
    const b = ev.target.closest('[data-agy]');
    if (!b) return;
    const { agy: what, id } = b.dataset;
    if (what === 'open') { openId = openId === id ? null : id; return renderSessions(); }
    if (what === 'cancel') { await api(`/sessions/${id}/cancel`, {}); toast('Cancel sent'); }
    if (what === 'close') { if (!confirm('Close this session? Its worktree and branch are kept for review.')) return; await api(`/sessions/${id}/close`, {}); }
    if (what === 'resume') {
      const input = drawer.querySelector(`[data-resume-for="${id}"]`);
      if (!input?.value.trim()) return;
      await api(`/sessions/${id}/resume`, { prompt: input.value }); input.value = '';
    }
    if (what === 'perm') await api(`/permissions/${id}`, { decision: b.dataset.decision });
    if (what === 'decide') {
      const decision = b.dataset.decision;
      if (!confirm(decision === 'approve' ? 'Approve this pipeline? Nothing is merged automatically; you get the merge commands to run yourself.' : 'Reject this pipeline?')) return;
      await api(`/pipelines/${id}/decision`, { decision });
    }
    load();
  }));
}

async function load() {
  if (!drawer || drawer.hidden) return;
  try {
    const perm = await api('/permissions');
    const badge = $('agy-perm-badge');
    if (badge) { badge.hidden = !perm.pending.length; badge.textContent = perm.pending.length || ''; }
    if (tab === 'overview') await renderHealth(false);
    if (tab === 'sessions') await renderSessions();
    if (tab === 'permissions') renderPerms(perm);
    if (tab === 'pipelines') await renderPipelines();
  } catch (e) { $('agy-status').textContent = `Error: ${e.message}`; }
}

async function renderHealth(fresh) {
  const { health: h } = await api(`/health${fresh ? '?fresh=1' : ''}`);
  $('agy-status').textContent = h.healthy ? `Antigravity CLI ${h.cli.version} · signed in · checked ${t(h.checkedAt)}` : 'Antigravity needs attention';
  const card = (title, ok, label, lines) => `<div class="tools-section agy-card"><div class="agy-card-head"><b>${esc(title)}</b>${pill(ok, label)}</div>${lines.filter(Boolean).map((l) => `<div class="agy-muted">${esc(l)}</div>`).join('')}</div>`;
  $('agy-health').innerHTML = [
    card('CLI (agy)', !!h.cli.version, h.cli.version ? `v${h.cli.version}` : 'missing', [h.cli.path, h.cli.error]),
    card('Authentication', h.auth.authenticated, h.auth.authenticated ? 'signed in' : 'not signed in', [`${h.auth.models} models available`, h.auth.error]),
    card('ACP', h.acp.available, h.acp.available ? 'available' : 'unavailable', [h.acp.note]),
    card('Antigravity App', h.app.installed ? (h.app.running ? true : null) : false, h.app.installed ? (h.app.running ? 'running' : 'installed, not running') : 'not installed', [h.app.path, h.app.version && `version ${h.app.version}`, h.app.protocolHandler && 'antigravity:// handler registered']),
    card('Remote Control', h.remoteControl.registered ? (h.remoteControl.running ? true : null) : false, h.remoteControl.daemon, [h.remoteControl.instanceName && `instance ${h.remoteControl.instanceName}`, 'App status and CLI execution status are tracked separately.']),
  ].join('');
  $('agy-rc').innerHTML = `<pre class="agy-pre">${esc(h.remoteControl.raw || '')}</pre>`;
}

async function renderSessions() {
  const { sessions } = await api('/sessions?limit=50');
  $('agy-sessions').innerHTML = sessions.length ? `<table class="agy-table"><thead><tr><th>Session</th><th>Profile</th><th>Status</th><th>Remote</th><th>Files</th><th>Updated</th><th></th></tr></thead><tbody>${sessions.map((s) => `
    <tr class="${s.id === openId ? 'is-open' : ''}">
      <td title="${esc(s.id)}">${esc(s.title)}<div class="agy-muted">${esc(s.workspace?.branch || '')}</div></td>
      <td>${esc(s.profile)}</td><td>${pill(s.status === 'completed' || s.status === 'idle' ? true : /fail|timeout|interrupted/.test(s.status) ? false : null, s.status)}</td>
      <td>${s.remote ? pill(s.remote.state === 'connected' ? true : s.remote.state === 'disconnected' ? false : null, s.remote.state) : '—'}</td>
      <td>${s.filesChanged}</td><td>${t(s.updatedAt)}</td>
      <td><button class="tb-btn" type="button" data-agy="open" data-id="${esc(s.id)}">${s.id === openId ? 'Hide' : 'Details'}</button>
        ${s.status === 'running' ? `<button class="tb-btn" type="button" data-agy="cancel" data-id="${esc(s.id)}">Cancel</button>` : ''}
        ${!['running', 'starting', 'closed'].includes(s.status) ? `<button class="tb-btn" type="button" data-agy="close" data-id="${esc(s.id)}">Close</button>` : ''}</td>
    </tr>`).join('')}</tbody></table>` : '<p class="agy-muted">No Antigravity sessions yet.</p>';
  if (!openId) { $('agy-session-detail').innerHTML = ''; return; }
  const [{ session: s }, { changes }, { logs }] = await Promise.all([api(`/sessions/${openId}`), api(`/sessions/${openId}/files`), api(`/sessions/${openId}/logs?limit=80`)]);
  const last = s.turns.at(-1);
  $('agy-session-detail').innerHTML = `<div class="tools-section">
    <b>${esc(s.title)}</b> ${pill(null, s.profile)} ${s.error ? `<div class="agy-bad">${esc(s.error)}</div>` : ''}
    <div class="agy-muted">Owner ${esc(s.owner)} · worktree ${esc(s.workspace?.worktreePath)} · conversation ${esc(s.conversationId || s.acpSessionId || '—')}</div>
    ${s.remote ? `<div class="agy-muted">Remote Control: ${esc(s.remote.state)}${s.remote.reason ? ` — ${esc(s.remote.reason)}` : ''}${s.remote.viewerAttached ? ' · browser view attached' : ''}${s.remote.url && s.remote.state === 'connected' ? ` · <a href="${esc(s.remote.url)}" target="_blank" rel="noopener noreferrer">open in browser</a>` : ''}</div>` : ''}
    <h4>Last response (turn ${s.turns.length})</h4><pre class="agy-pre">${esc(last?.response || '')}</pre>
    <h4>File changes (${changes.files.length})</h4><pre class="agy-pre">${esc(changes.files.map((f) => `${f.status.padEnd(2)} ${f.path}`).join('\n') || 'none')}\n\n${esc(changes.diffStat)}</pre>
    <h4>Live events</h4><pre class="agy-pre agy-events">${esc(logs.events.map((e) => `${t(e.ts)} ${e.type}${e.tool ? ` ${e.tool}` : ''}${e.state ? ` [${e.state}]` : ''}${e.text ? ` ${e.text.slice(0, 160)}` : ''}${e.paths?.length ? ` ${e.paths.join(', ')}` : ''}`).join('\n'))}</pre>
    ${logs.stderrTail ? `<h4>stderr</h4><pre class="agy-pre">${esc(logs.stderrTail)}</pre>` : ''}
    ${!['running', 'starting', 'closed'].includes(s.status) ? `<div class="agy-form"><label>Continue this session<textarea rows="3" data-resume-for="${esc(s.id)}"></textarea></label><button class="tb-btn" type="button" data-agy="resume" data-id="${esc(s.id)}">Send</button></div>` : ''}
  </div>`;
}

function renderPerms({ pending, history }) {
  $('agy-perms').innerHTML = `${pending.length ? pending.map((p) => `<div class="tools-section"><b>${esc(p.tool)}</b> ${pill(null, p.kind)}<div class="agy-muted">${esc(p.reason)}</div><div class="agy-muted">${esc(p.paths.join(', '))}</div>
      <button class="tb-btn" type="button" data-agy="perm" data-decision="allow" data-id="${esc(p.id)}">Allow once</button>
      <button class="tb-btn" type="button" data-agy="perm" data-decision="reject" data-id="${esc(p.id)}">Reject</button></div>`).join('') : '<p class="agy-muted">No pending requests.</p>'}
    <h4>Recent decisions</h4><pre class="agy-pre">${esc(history.map((h) => `${t(h.at)} ${h.decision.padEnd(6)} by ${h.by.padEnd(7)} ${h.kind} ${h.tool}`).join('\n') || 'none')}</pre>`;
}

async function renderPipelines() {
  const { pipelines } = await api('/pipelines');
  $('agy-pipelines').innerHTML = pipelines.map((p) => `<div class="tools-section">
    <b>${esc(p.masterTask.slice(0, 120))}</b> ${pill(p.status === 'approved' ? true : /fail|rejected|interrupted/.test(p.status) ? false : null, p.status)}
    <div class="agy-muted">${esc(p.id)} · ${t(p.createdAt)}${p.error ? ` · ${esc(p.error)}` : ''}</div>
    <table class="agy-table"><thead><tr><th>Subtask</th><th>Status</th><th>Claude</th><th>Codex</th><th>Files</th><th>Branch</th></tr></thead><tbody>${p.subtasks.map((s) => `<tr><td>${esc(s.id)}: ${esc(s.title)}</td><td>${esc(s.status)}</td>
      <td>${esc(s.reviews.claude.map((r) => r.verdict).join(' → ') || '—')}</td><td>${esc(s.reviews.codex?.verdict || '—')}</td><td>${s.files?.length ?? 0}</td><td>${esc(s.branch || '')}</td></tr>`).join('')}</tbody></table>
    ${p.qa ? `<div>QA gates ${pill(p.qa.passed, p.qa.passed ? 'passed' : 'blocked')}</div>${p.qa.blockers.length ? `<pre class="agy-pre">${esc(p.qa.blockers.join('\n'))}</pre>` : ''}` : ''}
    ${p.status === 'awaiting_approval' ? `<button class="tb-btn" type="button" data-agy="decide" data-decision="approve" data-id="${esc(p.id)}">Approve…</button> <button class="tb-btn" type="button" data-agy="decide" data-decision="reject" data-id="${esc(p.id)}">Reject…</button>` : ''}
    ${p.approval?.mergeCommands?.length ? `<h4>Merge yourself after reading the diff</h4><pre class="agy-pre">${esc(p.approval.mergeCommands.join('\n'))}</pre>` : ''}
  </div>`).join('') || '<p class="agy-muted">No pipelines yet.</p>';
}
