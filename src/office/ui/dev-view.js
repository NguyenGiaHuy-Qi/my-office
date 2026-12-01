// Development orchestration workspace UI: Dashboard, New task, Models, and Task inspection (Monitor, Reviews,
// Iterations, Quality, Delivery). Backed by /api/antigravity/* and live office:antigravity events.
import { TOKEN } from '../net/live.js';
import { toast } from './activity.js';

const ACTIVE_STATUSES = new Set(['planning', 'implementing', 'reviewing', 'qa']);
const GATE_KEYS = ['requirements', 'implementation', 'testing', 'regression', 'security', 'build', 'evidence'];

let drawer = null;
let tab = 'dashboard';
let subtab = 'monitor';
let selectedId = null;
let pollTimer = null;
let reloadTimer = null;
let lastLoadAt = 0;
let loadSeq = 0;
let cachedModels = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dash = (v) => (v == null || v === '' ? '—' : esc(v));
const t = (ms) => (ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
const $ = (id) => document.getElementById(id);

function toneOf(status) {
  if (['approved', 'COMPLETE', 'PASS', 'passed', 'completed', 'reviewed', 'resolved', 'approve'].includes(status)) return true;
  if (['failed', 'FAILED', 'FAIL', 'BLOCKED', 'blocked', 'rejected', 'interrupted', 'error', 'changes_requested', 'recurring'].includes(status)) return false;
  return null;
}

const pill = (ok, label) => `<span class="agy-pill ${ok === true ? 'is-ok' : ok === false ? 'is-bad' : 'is-warn'}">${esc(label || '—')}</span>`;
const statusPill = (status) => (status ? pill(toneOf(status), status) : '—');

async function api(path, body) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `/api/antigravity${path}${TOKEN ? `${sep}k=${encodeURIComponent(TOKEN)}` : ''}`;
  const r = await fetch(url, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (!j.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

const act = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };

function setTab(next) {
  tab = next;
  drawer.querySelectorAll('#dev-tabs [data-dt]').forEach((b) => {
    const on = b.dataset.dt === tab;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  });
  drawer.querySelectorAll('.dev-pane').forEach((p) => { p.hidden = p.id !== `dev-pane-${tab}`; });
}

function setSubtab(next) {
  subtab = next;
  drawer.querySelectorAll('#dev-subtabs [data-dst]').forEach((b) => {
    const on = b.dataset.dst === subtab;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  });
  drawer.querySelectorAll('.dev-subpane').forEach((p) => { p.hidden = p.id !== `dev-subpane-${subtab}`; });
}

function scheduleReload() {
  if (!drawer || drawer.hidden) return;
  const elapsed = Date.now() - lastLoadAt;
  if (elapsed >= 1000) {
    clearTimeout(reloadTimer);
    reloadTimer = null;
    load();
    return;
  }
  if (!reloadTimer) {
    reloadTimer = setTimeout(() => {
      reloadTimer = null;
      if (drawer && !drawer.hidden) load();
    }, 1000 - elapsed);
  }
}

export const setup = setupDevView;
export function setupDevView() {
  drawer = $('dr-dev');
  const btn = $('btn-dev');
  if (!drawer) return;

  const setOpen = (open) => {
    drawer.hidden = !open;
    btn?.setAttribute('aria-pressed', String(open));
    clearInterval(pollTimer); pollTimer = null;
    clearTimeout(reloadTimer); reloadTimer = null;
    if (open) {
      load();
      pollTimer = setInterval(load, 10_000);
    }
  };

  btn?.addEventListener('click', () => setOpen(drawer.hidden));
  drawer.querySelector('[data-close]')?.addEventListener('click', () => setOpen(false));

  drawer.querySelectorAll('#dev-tabs [data-dt]').forEach((b) => b.addEventListener('click', () => {
    setTab(b.dataset.dt);
    load();
  }));

  drawer.querySelectorAll('#dev-subtabs [data-dst]').forEach((b) => b.addEventListener('click', () => {
    setSubtab(b.dataset.dst);
    load();
  }));

  window.addEventListener('office:antigravity', () => {
    if (drawer && !drawer.hidden) scheduleReload();
  });

  $('dev-new-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    const submitBtn = $('dev-new-submit');
    const msg = $('dev-new-msg');
    const f = new FormData(form);
    const criteria = String(f.get('acceptanceCriteria') || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const body = {
      kind: String(f.get('kind') || 'feature'),
      title: String(f.get('title') || '').trim(),
      masterTask: String(f.get('masterTask') || '').trim(),
      dir: String(f.get('dir') || '').trim(),
      acceptanceCriteria: criteria,
      testCommand: String(f.get('testCommand') || '').trim() || null,
      regressionCommand: String(f.get('regressionCommand') || '').trim() || null,
      buildCommand: String(f.get('buildCommand') || '').trim() || null,
      model: String(f.get('model') || 'BEST_AVAILABLE'),
      maxCorrections: Math.min(Math.max(Number(f.get('maxCorrections')) || 3, 1), 3),
    };

    if (submitBtn) submitBtn.disabled = true;
    if (msg) { msg.className = 'agy-muted'; msg.textContent = 'Starting task...'; }
    try {
      const r = await api('/pipelines', body);
      selectedId = r.pipeline.id;
      if (msg) { msg.className = 'agy-muted'; msg.textContent = `Started ${r.pipeline.id}`; }
      setTab('task');
      setSubtab('monitor');
      await load();
    } catch (e) {
      if (msg) { msg.className = 'agy-bad'; msg.textContent = e.message; }
      toast(e.message);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  drawer.addEventListener('change', (ev) => {
    if (ev.target.id === 'dev-task-select') {
      selectedId = ev.target.value || null;
      load();
    }
  });

  drawer.addEventListener('keydown', (ev) => {
    const row = ev.target.closest('tr[data-dev="open-task"]');
    if (row && (ev.key === 'Enter' || ev.key === ' ')) {
      ev.preventDefault();
      selectedId = row.dataset.id;
      setTab('task');
      load();
    }
  });

  drawer.addEventListener('click', act(async (ev) => {
    const el = ev.target.closest('[data-dev]');
    if (!el) return;
    const { dev: what, id, decision } = el.dataset;
    if (what === 'open-task') {
      selectedId = id;
      setTab('task');
      await load();
      return;
    }
    if (what === 'refresh') {
      await load();
      return;
    }
    if (what === 'decide') {
      const promptText = decision === 'approve'
        ? 'Approve this task? Nothing is merged automatically; My Office will print the git merge commands for you to run after reading the diff.'
        : 'Reject this task? Nothing will be merged.';
      if (!confirm(promptText)) return;
      await api(`/pipelines/${id}/decision`, { decision });
      toast(`Pipeline ${decision === 'approve' ? 'approved' : 'rejected'}`);
      await load();
      return;
    }
    if (what === 'resume') {
      await api(`/pipelines/${id}/resume`, {});
      toast('Pipeline resumed');
      await load();
    }
  }));

  drawer.addEventListener('submit', act(async (ev) => {
    if (ev.target.id !== 'dev-models-form') return;
    ev.preventDefault();
    const sel = $('dev-default-model');
    const nextDefault = sel?.value;
    if (!nextDefault) return;
    if (!confirm(`Save default Antigravity model as "${nextDefault}"?`)) return;
    const rank = Array.isArray(cachedModels?.config?.rank) ? cachedModels.config.rank : undefined;
    const r = await api('/models', { default: nextDefault, ...(rank ? { rank } : {}) });
    if (cachedModels) cachedModels.config = r.config;
    toast('Default model saved');
    await load();
  }));
}

async function load() {
  if (!drawer || drawer.hidden) return;
  lastLoadAt = Date.now();
  const seq = ++loadSeq;
  try {
    if (tab === 'dashboard') {
      const { pipelines } = await api('/pipelines');
      if (seq !== loadSeq) return;
      renderDashboard(pipelines || []);
      $('dev-status').textContent = `${(pipelines || []).length} pipeline(s) · updated ${t(Date.now())}`;
      return;
    }
    if (tab === 'new') {
      try {
        const m = await api('/models');
        if (seq !== loadSeq) return;
        cachedModels = m;
        syncNewModelSelect(m);
      } catch (e) {
        const msg = $('dev-new-msg');
        if (msg && !msg.textContent) { msg.className = 'agy-bad'; msg.textContent = e.message; }
      }
      $('dev-status').textContent = 'Create a new development pipeline';
      return;
    }
    if (tab === 'models') {
      const m = await api('/models');
      if (seq !== loadSeq) return;
      cachedModels = m;
      if (document.activeElement?.id !== 'dev-default-model') renderModels(m);
      $('dev-status').textContent = `${(m.models || []).length} model(s) listed · best: ${m.best || 'none'}`;
      return;
    }
    if (tab === 'task') {
      const { pipelines } = await api('/pipelines');
      if (seq !== loadSeq) return;
      const list = pipelines || [];
      if (!selectedId || !list.some((p) => p.id === selectedId)) selectedId = list[0]?.id || null;
      if (!selectedId) {
        renderEmptyTask();
        $('dev-status').textContent = 'No pipeline selected';
        return;
      }
      const { pipeline: p } = await api(`/pipelines/${selectedId}`);
      if (seq !== loadSeq) return;
      await renderTask(p, list, seq);
      $('dev-status').textContent = `${p.title || p.id} · ${p.status}${p.finalStatus ? ` · ${p.finalStatus}` : ''}`;
    }
  } catch (e) {
    if (seq === loadSeq) $('dev-status').textContent = `Error: ${e.message}`;
  }
}

function syncNewModelSelect(m) {
  const sel = $('dev-model-select');
  if (!sel || document.activeElement === sel) return;
  const cur = sel.value || 'BEST_AVAILABLE';
  const ids = Array.isArray(m?.models) ? m.models : [];
  const best = m?.best || null;
  const opts = [
    `<option value="BEST_AVAILABLE">BEST_AVAILABLE${best ? ` (${esc(best)})` : ''}</option>`,
    ...ids.map((id) => `<option value="${esc(id)}">${esc(id)}</option>`),
  ];
  if (cur && cur !== 'BEST_AVAILABLE' && !ids.includes(cur)) {
    opts.push(`<option value="${esc(cur)}">${esc(cur)} (unavailable)</option>`);
  }
  const nextHtml = opts.join('');
  if (sel.dataset.sig === nextHtml) return;
  sel.dataset.sig = nextHtml;
  sel.innerHTML = nextHtml;
  sel.value = cur;
}

function renderDashboard(pipelines) {
  const active = pipelines.filter((p) => ACTIVE_STATUSES.has(p.status)).length;
  const awaiting = pipelines.filter((p) => p.status === 'awaiting_approval').length;
  const failed = pipelines.filter((p) => ['failed', 'interrupted'].includes(p.status)).length;
  const completed = pipelines.filter((p) => p.status === 'approved').length;

  const finalCounts = { COMPLETE: 0, COMPLETE_WITH_LIMITATIONS: 0, BLOCKED: 0, FAILED: 0 };
  for (const p of pipelines) {
    if (p.finalStatus && p.finalStatus in finalCounts) finalCounts[p.finalStatus]++;
  }

  const metric = (val, lbl) => `<div class="tools-metric-card"><span class="val">${esc(val)}</span><span class="lbl">${esc(lbl)}</span></div>`;

  const rows = pipelines.map((p) => {
    const title = p.title || (p.masterTask ? p.masterTask.slice(0, 80) : '—');
    const model = p.modelSelection?.resolved || p.modelSelection?.requested || '—';
    const subCount = Array.isArray(p.subtasks) ? p.subtasks.length : 0;
    return `<tr class="dev-row-btn" data-dev="open-task" data-id="${esc(p.id)}" tabindex="0" role="button" aria-label="Open task ${esc(title)}">
      <td><b>${esc(title)}</b><div class="agy-muted">${esc(p.id)}</div></td>
      <td>${dash(p.kind)}</td>
      <td>${statusPill(p.status)}</td>
      <td>${statusPill(p.finalStatus)}</td>
      <td>${dash(model)}</td>
      <td>${esc(subCount)}</td>
      <td>${t(p.updatedAt || p.createdAt)}</td>
    </tr>`;
  }).join('');

  $('dev-dashboard').innerHTML = `
    <div class="tools-section">
      <div class="agy-card-head">
        <b>Pipeline overview</b>
        <button class="tb-btn" type="button" data-dev="refresh">Refresh</button>
      </div>
      <div class="tools-metric-grid">
        ${metric(active, 'Active (plan / impl / review / qa)')}
        ${metric(awaiting, 'Awaiting approval')}
        ${metric(failed, 'Failed / interrupted')}
        ${metric(completed, 'Completed (approved)')}
      </div>
      <div class="tools-metric-grid">
        ${metric(finalCounts.COMPLETE, 'COMPLETE')}
        ${metric(finalCounts.COMPLETE_WITH_LIMITATIONS, 'COMPLETE_WITH_LIMITATIONS')}
        ${metric(finalCounts.BLOCKED, 'BLOCKED')}
        ${metric(finalCounts.FAILED, 'FAILED')}
      </div>
    </div>
    <div class="tools-section">
      <b>Tasks (${pipelines.length})</b>
      ${pipelines.length ? `<table class="agy-table"><thead><tr><th>Title</th><th>Kind</th><th>Status</th><th>Final status</th><th>Model</th><th>Subtasks</th><th>Updated</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="agy-muted">No development pipelines yet.</p>'}
    </div>`;
}

function renderModels(m) {
  const ids = Array.isArray(m?.models) ? m.models : [];
  const cfg = m?.config || { default: 'BEST_AVAILABLE', rank: [] };
  const rank = Array.isArray(cfg.rank) ? cfg.rank : [];
  const best = m?.best || null;
  const opts = ['BEST_AVAILABLE', ...ids, ...(cfg.default && cfg.default !== 'BEST_AVAILABLE' && !ids.includes(cfg.default) ? [cfg.default] : [])];

  $('dev-models').innerHTML = `
    <div class="tools-section">
      <b>Antigravity models</b>
      <p class="agy-muted">agy exposes model ids and labels only; BEST_AVAILABLE resolves by the configured ranking below, not a capability API.</p>
      <div class="agy-grid">
        <div class="tools-section agy-card">
          <div class="agy-card-head"><b>BEST_AVAILABLE resolves to</b>${best ? pill(true, best) : pill(false, 'none')}</div>
          <div class="agy-muted">Configured default: ${dash(cfg.default)}</div>
        </div>
        <div class="tools-section agy-card">
          <div class="agy-card-head"><b>Available models</b>${pill(ids.length > 0, `${ids.length} listed`)}</div>
          <div class="agy-muted">${ids.length ? ids.map((id) => esc(id)).join(', ') : 'No models returned by agy.'}</div>
        </div>
      </div>
      <form id="dev-models-form" class="agy-form">
        <label for="dev-default-model">Default model for pipelines
          <select id="dev-default-model" name="default" class="tools-select">
            ${opts.map((v) => `<option value="${esc(v)}"${v === cfg.default ? ' selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
        </label>
        <button type="submit" class="tb-btn">Save default…</button>
      </form>
    </div>
    <div class="tools-section">
      <b>Configured ranking (${rank.length})</b>
      ${rank.length ? `<table class="agy-table"><thead><tr><th>#</th><th>Model ID</th><th>Availability</th></tr></thead><tbody>${rank.map((id, i) => `<tr><td>${i + 1}</td><td><code>${esc(id)}</code></td><td>${ids.includes(id) ? pill(true, 'available') : pill(null, 'not listed')}</td></tr>`).join('')}</tbody></table>` : '<p class="agy-muted">—</p>'}
    </div>`;
}

function renderEmptyTask() {
  $('dev-task-head').innerHTML = '';
  const msg = '<p class="agy-muted">No pipeline selected. Create a task in "New task" or select one from "Dashboard".</p>';
  for (const name of ['monitor', 'reviews', 'iterations', 'quality', 'delivery']) {
    const pane = $(`dev-subpane-${name}`);
    if (pane) pane.innerHTML = msg;
  }
}

async function renderTask(p, list, seq) {
  if (document.activeElement?.id !== 'dev-task-select') {
    const title = p.title || (p.masterTask ? p.masterTask.slice(0, 80) : p.id);
    $('dev-task-head').innerHTML = `<div class="tools-section dev-task-head">
      <div>
        <b>${esc(title)}</b> ${statusPill(p.status)} ${p.finalStatus ? statusPill(p.finalStatus) : ''}
        <div class="agy-muted">${esc(p.id)} · kind: ${dash(p.kind)} · created ${t(p.createdAt)}</div>
      </div>
      <label for="dev-task-select" class="agy-muted">Task
        <select id="dev-task-select" class="tools-select">
          ${list.map((item) => `<option value="${esc(item.id)}"${item.id === p.id ? ' selected' : ''}>${esc(item.title || item.masterTask?.slice(0, 50) || item.id)} (${esc(item.status)})</option>`).join('')}
        </select>
      </label>
    </div>`;
  }

  if (subtab === 'monitor') await renderMonitor(p, seq);
  if (subtab === 'reviews') renderReviews(p);
  if (subtab === 'iterations') renderIterations(p);
  if (subtab === 'quality') renderQuality(p);
  if (subtab === 'delivery') renderDelivery(p);
}

async function renderMonitor(p, seq) {
  const subs = Array.isArray(p.subtasks) ? p.subtasks : [];
  const steps = Array.isArray(p.steps) ? p.steps : [];
  const curStep = steps.at(-1);
  const reqModel = p.modelSelection?.resolved || p.modelSelection?.requested || null;

  const subRows = subs.map((s) => {
    const mismatch = Boolean(s.modelUsed && reqModel && s.modelUsed !== reqModel);
    let modelCell;
    if (mismatch) {
      modelCell = `${dash(reqModel)} / ${pill(false, `mismatch: ${s.modelUsed}`)}`;
    } else if (s.modelUsed) {
      modelCell = `${dash(reqModel)} / ${esc(s.modelUsed)}`;
    } else if (s.modelVerified === false) {
      modelCell = `${dash(reqModel)} / <span class="agy-muted">not reported</span>`;
    } else {
      modelCell = `${dash(reqModel)} / —`;
    }
    return `<tr>
      <td><b>${esc(s.id)}</b>: ${dash(s.title)}</td>
      <td>${statusPill(s.status)}</td>
      <td><code>${dash(s.sessionId)}</code></td>
      <td>${dash(s.branch)}</td>
      <td>${modelCell}</td>
      <td>${Array.isArray(s.files) ? s.files.length : 0}</td>
      <td><pre class="agy-pre">${dash(s.diffStat)}</pre></td>
    </tr>`;
  }).join('');

  const liveSub = subs.find((s) => s.status === 'implementing' && s.sessionId)
    || (ACTIVE_STATUSES.has(p.status) ? [...subs].reverse().find((s) => s.sessionId) : null);

  let liveHtml = '<p class="agy-muted">No subtask session is currently running.</p>';
  if (liveSub?.sessionId) {
    const [logsRes, filesRes] = await Promise.all([
      api(`/sessions/${liveSub.sessionId}/logs?limit=80`).catch((e) => ({ error: e.message })),
      api(`/sessions/${liveSub.sessionId}/files`).catch((e) => ({ error: e.message })),
    ]);
    if (seq !== loadSeq) return;
    const events = logsRes?.logs?.events || [];
    const files = filesRes?.changes?.files || [];
    liveHtml = `
      <div class="agy-muted">Session <code>${esc(liveSub.sessionId)}</code> (${esc(liveSub.id)})</div>
      ${logsRes?.error ? `<div class="agy-bad">${esc(logsRes.error)}</div>` : ''}
      <h4>Live events (${events.length})</h4>
      <pre class="agy-pre">${esc(events.map((e) => `${t(e.ts)} ${e.type}${e.tool ? ` ${e.tool}` : ''}${e.state ? ` [${e.state}]` : ''}${e.text ? ` ${e.text.slice(0, 160)}` : ''}${e.paths?.length ? ` ${e.paths.join(', ')}` : ''}`).join('\n') || 'No events yet.')}</pre>
      <h4>Live session files (${files.length})</h4>
      ${filesRes?.error ? `<div class="agy-bad">${esc(filesRes.error)}</div>` : `<pre class="agy-pre">${esc(files.map((f) => `${String(f.status || '').padEnd(2)} ${f.path}`).join('\n') || 'No file changes yet.')}</pre>`}`;
  }

  $('dev-subpane-monitor').innerHTML = `
    <div class="tools-section">
      <div class="agy-card-head">
        <b>Pipeline state</b>
        ${statusPill(p.status)}
      </div>
      <div class="agy-muted">Current step: ${curStep ? `${esc(curStep.name)} (${esc(curStep.status)}) · ${t(curStep.at)}` : '—'}</div>
      ${curStep?.detail ? `<div class="agy-muted">${esc(curStep.detail)}</div>` : ''}
      ${p.error ? `<div class="agy-bad">${esc(p.error)}</div>` : ''}
    </div>
    <div class="tools-section">
      <b>Subtasks (${subs.length})</b>
      ${subs.length ? `<table class="agy-table"><thead><tr><th>Subtask</th><th>Status</th><th>Session</th><th>Branch</th><th>Requested / Used model</th><th>Files</th><th>diffStat</th></tr></thead><tbody>${subRows}</tbody></table>` : '<p class="agy-muted">No subtasks planned yet.</p>'}
    </div>
    <div class="tools-section">
      <b>Running session feed</b>
      ${liveHtml}
    </div>`;
}

function renderIssueList(issues) {
  if (!Array.isArray(issues) || !issues.length) return '<div class="agy-muted">Issues: none</div>';
  return `<table class="agy-table"><thead><tr><th>Severity</th><th>Category</th><th>Title</th><th>Detail</th><th>File</th></tr></thead><tbody>${issues.map((i) => `<tr>
    <td>${pill(['low', 'informational'].includes(i?.severity) ? null : false, i?.severity || 'medium')}</td>
    <td>${dash(i?.category)}</td>
    <td>${dash(i?.title)}</td>
    <td>${dash(i?.detail)}</td>
    <td><code>${dash(i?.file)}</code></td>
  </tr>`).join('')}</tbody></table>`;
}

function renderReviewBlock(title, r) {
  if (!r) return `<div class="agy-muted">${esc(title)}: —</div>`;
  const criteria = Array.isArray(r.criteria) ? r.criteria : [];
  return `<div class="tool-item-card">
    <div class="agy-card-head"><b>${esc(title)}</b>${statusPill(r.verdict)}</div>
    <div class="agy-muted">${dash(r.summary)}</div>
    ${criteria.length ? `<div>${criteria.map((c) => `<div>${pill(c.met === true, c.met === true ? 'met' : 'unmet')} ${esc(c.criterion)}</div>`).join('')}</div>` : '<div class="agy-muted">Criteria: —</div>'}
    ${renderIssueList(r.issues)}
  </div>`;
}

function renderReviews(p) {
  const subs = Array.isArray(p.subtasks) ? p.subtasks : [];
  $('dev-subpane-reviews').innerHTML = subs.length ? subs.map((s) => {
    const claudeRevs = Array.isArray(s.reviews?.claude) ? s.reviews.claude : [];
    const codexRev = s.reviews?.codex || null;
    return `<div class="tools-section">
      <b>${esc(s.id)}: ${dash(s.title)}</b>
      ${claudeRevs.length ? claudeRevs.map((r, i) => renderReviewBlock(`Claude round ${i + 1}`, r)).join('') : '<div class="agy-muted">Claude reviews: —</div>'}
      ${renderReviewBlock('Codex independent review', codexRev)}
    </div>`;
  }).join('') : '<p class="agy-muted">No subtasks yet.</p>';
}

function renderIterations(p) {
  const subs = Array.isArray(p.subtasks) ? p.subtasks : [];
  const maxCorr = p.maxCorrections ?? '—';
  $('dev-subpane-iterations').innerHTML = subs.length ? subs.map((s) => {
    const rounds = Array.isArray(s.rounds) ? s.rounds : [];
    const defects = Array.isArray(s.defects) ? s.defects : [];
    const curRound = rounds.length || (Array.isArray(s.reviews?.claude) ? s.reviews.claude.length : 0);
    return `<div class="tools-section">
      <div class="agy-card-head">
        <b>${esc(s.id)}: ${dash(s.title)}</b>
        <span class="agy-muted">Round ${esc(curRound)} · Corrections ${esc(s.corrections ?? 0)} / ${esc(maxCorr)}</span>
      </div>
      ${s.blocked ? `<div class="agy-bad"><b>Blocked:</b> ${esc(s.blocked)}</div>` : ''}
      <h4>Rounds (${rounds.length})</h4>
      ${rounds.length ? `<table class="agy-table"><thead><tr><th>Round</th><th>Verdict</th><th>Open defects</th><th>Tests (pass / fail)</th><th>Regression</th><th>Diff hash</th></tr></thead><tbody>${rounds.map((rd) => `<tr>
        <td>${esc(rd.round ?? '—')}</td>
        <td>${statusPill(rd.verdict)}</td>
        <td>${esc(rd.openDefects ?? '—')}</td>
        <td>${rd.tests ? `${esc(rd.tests.passed ?? 0)} / ${esc(rd.tests.failed ?? 0)}` : '—'}</td>
        <td>${rd.regression ? pill(false, 'regression') : '—'}</td>
        <td><code>${rd.diffHash ? esc(String(rd.diffHash).slice(0, 8)) : '—'}</code></td>
      </tr>`).join('')}</tbody></table>` : '<p class="agy-muted">No review rounds recorded.</p>'}
      <h4>Defects (${defects.length})</h4>
      ${defects.length ? `<table class="agy-table"><thead><tr><th>Status</th><th>Severity</th><th>Category</th><th>Title</th><th>File</th><th>Attempts</th><th>Rounds</th></tr></thead><tbody>${defects.map((d) => `<tr>
        <td>${statusPill(d.status)}</td>
        <td>${pill(['low', 'informational'].includes(d.severity) ? null : false, d.severity || 'medium')}</td>
        <td>${dash(d.category)}</td>
        <td><b>${dash(d.title)}</b><div class="agy-muted">${esc(d.detail || '')}</div></td>
        <td><code>${dash(d.file)}</code></td>
        <td>${esc(d.attempts ?? 1)}</td>
        <td>${d.firstRound != null ? `R${esc(d.firstRound)}-R${esc(d.lastRound ?? d.firstRound)}${d.resolvedRound ? ` (resolved R${esc(d.resolvedRound)})` : ''}` : '—'}</td>
      </tr>`).join('')}</tbody></table>` : '<p class="agy-muted">No defects recorded.</p>'}
    </div>`;
  }).join('') : '<p class="agy-muted">No subtasks yet.</p>';
}

function renderQuality(p) {
  const subs = Array.isArray(p.subtasks) ? p.subtasks : [];
  const criteria = Array.isArray(p.acceptanceCriteria) ? p.acceptanceCriteria : [];
  const gatesHtml = p.gates
    ? `<table class="agy-table"><thead><tr><th>Gate</th><th>Status</th><th>Reason</th></tr></thead><tbody>${GATE_KEYS.map((k) => {
      const g = p.gates[k];
      return `<tr><td><b>${esc(k)}</b></td><td>${statusPill(g?.status)}</td><td>${dash(g?.reason)}</td></tr>`;
    }).join('')}</tbody></table>`
    : p.qa
      ? `<div>Legacy QA ${pill(!!p.qa.passed, p.qa.passed ? 'passed' : 'blocked')}</div>${p.qa.blockers?.length ? `<pre class="agy-pre">${esc(p.qa.blockers.join('\n'))}</pre>` : ''}`
      : '<p class="agy-muted">—</p>';

  const checkRows = subs.flatMap((s) => [
    s.tests ? { sub: s.id, kind: 'test', ...s.tests } : null,
    s.regression ? { sub: s.id, kind: 'regression', ...s.regression } : null,
    s.build ? { sub: s.id, kind: 'build', ...s.build } : null,
  ].filter(Boolean));

  $('dev-subpane-quality').innerHTML = `
    <div class="tools-section">
      <b>Quality gates</b>
      ${gatesHtml}
    </div>
    <div class="tools-section">
      <b>Acceptance criteria (${criteria.length})</b>
      ${criteria.length ? `<ul>${criteria.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '<p class="agy-muted">—</p>'}
    </div>
    <div class="tools-section">
      <b>Test, regression, and build results</b>
      ${checkRows.length ? `<table class="agy-table"><thead><tr><th>Subtask</th><th>Check</th><th>Status</th><th>Passed / Failed</th><th>Exit</th><th>Tail</th></tr></thead><tbody>${checkRows.map((c) => `<tr>
        <td>${esc(c.sub)}</td><td>${esc(c.kind)}</td><td>${statusPill(c.status)}</td>
        <td>${esc(c.passed ?? 0)} / ${esc(c.failed ?? 0)}</td><td>${esc(c.exitCode ?? '—')}</td>
        <td><pre class="agy-pre">${dash(c.tail)}</pre></td>
      </tr>`).join('')}</tbody></table>` : '<p class="agy-muted">—</p>'}
    </div>`;
}

function renderDelivery(p) {
  const d = p.delivery || null;
  const subs = Array.isArray(p.subtasks) ? p.subtasks : [];
  const finalSt = d?.finalStatus || p.finalStatus || null;
  const m = d?.model || p.modelSelection || null;
  const usedModels = Array.isArray(m?.used) ? m.used : [...new Set(subs.map((s) => s.modelUsed).filter(Boolean))];
  const changedFiles = Array.isArray(d?.changedFiles)
    ? d.changedFiles
    : subs.flatMap((s) => (s.files || []).map((f) => ({ subtask: s.id, path: f.path, status: f.status })));
  const timeline = Array.isArray(d?.timeline) ? d.timeline : (Array.isArray(p.steps) ? p.steps : []);
  const reviews = Array.isArray(d?.reviews)
    ? d.reviews
    : subs.flatMap((s) => [
      ...(Array.isArray(s.reviews?.claude) ? s.reviews.claude.map((r, i) => ({ subtask: s.id, reviewer: 'claude', round: i + 1, verdict: r.verdict, summary: r.summary, issues: r.issues })) : []),
      ...(s.reviews?.codex ? [{ subtask: s.id, reviewer: 'codex', round: (s.reviews?.claude?.length || 0) || 1, verdict: s.reviews.codex.verdict, summary: s.reviews.codex.summary, issues: s.reviews.codex.issues }] : []),
    ]);
  const tests = Array.isArray(d?.tests) ? d.tests : [];
  const limitations = Array.isArray(d?.limitations) ? d.limitations : (m?.limitations || []);
  const cyclesMax = d?.cycles?.max ?? p.maxCorrections ?? '—';
  const cyclesUsed = d?.cycles?.used || Object.fromEntries(subs.map((s) => [s.id, s.corrections ?? 0]));

  $('dev-subpane-delivery').innerHTML = `
    <div class="tools-section">
      <div class="agy-card-head">
        <b>Delivery summary</b>
        ${statusPill(finalSt)}
      </div>
      <p>${dash(d?.summary || p.error)}</p>
      <div class="dev-actions">
        ${p.status === 'awaiting_approval' ? `
          <button class="btn btn--primary btn--sm" type="button" data-dev="decide" data-decision="approve" data-id="${esc(p.id)}">Approve…</button>
          <button class="btn btn--danger btn--sm" type="button" data-dev="decide" data-decision="reject" data-id="${esc(p.id)}">Reject…</button>
        ` : ''}
        ${['interrupted', 'failed'].includes(p.status) ? `
          <button class="tb-btn" type="button" data-dev="resume" data-id="${esc(p.id)}">Resume…</button>
        ` : ''}
      </div>
      ${p.status === 'awaiting_approval' ? '<p class="agy-muted">Nothing has been merged. Approving only records your decision and prints git merge commands.</p>' : ''}
      ${p.approval ? `<div class="agy-muted">Decision: ${dash(p.approval.decision)} at ${t(p.approval.at)}${p.approval.note ? ` · ${esc(p.approval.note)}` : ''}</div>` : ''}
      ${p.approval?.mergeCommands?.length ? `<h4>Merge commands (run yourself after reading the diff)</h4><pre class="agy-pre">${esc(p.approval.mergeCommands.join('\n'))}</pre>` : ''}
    </div>

    <div class="tools-section">
      <b>Model provenance</b>
      <table class="agy-table"><tbody>
        <tr><th>Requested</th><td>${dash(m?.requested)}</td><th>Resolved</th><td>${dash(m?.resolved)}</td></tr>
        <tr><th>Source</th><td>${dash(m?.source)}</td><th>Used</th><td>${usedModels.length ? esc(usedModels.join(', ')) : '—'}</td></tr>
      </tbody></table>
      <b>Cycles used (max ${esc(cyclesMax)})</b>
      ${Object.keys(cyclesUsed).length ? `<div class="agy-muted">${Object.entries(cyclesUsed).map(([id, n]) => `${esc(id)}: ${esc(n)} / ${esc(cyclesMax)}`).join(' · ')}</div>` : '<p class="agy-muted">—</p>'}
      <h4>Limitations (${limitations.length})</h4>
      ${limitations.length ? `<ul>${limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="agy-muted">—</p>'}
    </div>

    <div class="tools-section">
      <b>Changed files (${changedFiles.length})</b>
      ${changedFiles.length ? `<table class="agy-table"><thead><tr><th>Subtask</th><th>Status</th><th>Path</th></tr></thead><tbody>${changedFiles.map((f) => `<tr><td>${dash(f.subtask)}</td><td>${dash(f.status)}</td><td><code>${dash(f.path)}</code></td></tr>`).join('')}</tbody></table>` : '<p class="agy-muted">—</p>'}
    </div>

    <div class="tools-section">
      <b>Review history (${reviews.length})</b>
      ${reviews.length ? `<table class="agy-table"><thead><tr><th>Subtask</th><th>Reviewer</th><th>Round</th><th>Verdict</th><th>Issues</th><th>Summary</th></tr></thead><tbody>${reviews.map((r) => `<tr><td>${dash(r.subtask)}</td><td>${dash(r.reviewer)}</td><td>${esc(r.round ?? '—')}</td><td>${statusPill(r.verdict)}</td><td>${Array.isArray(r.issues) ? r.issues.length : 0}</td><td>${dash(r.summary)}</td></tr>`).join('')}</tbody></table>` : '<p class="agy-muted">—</p>'}
    </div>

    <div class="tools-section">
      <b>Tests (${tests.length})</b>
      ${tests.length ? `<table class="agy-table"><thead><tr><th>Subtask</th><th>Round</th><th>Kind</th><th>Status</th><th>Passed / Failed</th></tr></thead><tbody>${tests.map((tr) => `<tr><td>${dash(tr.subtask)}</td><td>${esc(tr.round ?? '—')}</td><td>${dash(tr.kind || 'test')}</td><td>${statusPill(tr.status)}</td><td>${esc(tr.passed ?? 0)} / ${esc(tr.failed ?? 0)}</td></tr>`).join('')}</tbody></table>` : '<p class="agy-muted">—</p>'}
    </div>

    <div class="tools-section">
      <b>Timeline (${timeline.length})</b>
      ${timeline.length ? `<table class="agy-table"><thead><tr><th>Time</th><th>Step</th><th>Status</th><th>Detail</th></tr></thead><tbody>${timeline.map((s) => `<tr><td>${t(s.at)}</td><td>${dash(s.name)}</td><td>${statusPill(s.status)}</td><td>${dash(s.detail)}</td></tr>`).join('')}</tbody></table>` : '<p class="agy-muted">—</p>'}
    </div>`;
}
