// "🎬 Làm video" (server/videos.mjs): a short Roblox-style video made by an AI agent. Say what it is about and pick
// the AI (the ones that can't run every step from here are shown with the reason); if Roblox Studio can't be used,
// the sheet says why it would be better and asks before going on without it. Each video then shows its percentage,
// the step it is on and about how many minutes are left.
import { el } from '../core/env.js';
import { icon } from './icons.js';
import { toast } from './activity.js';
import { TOKEN } from '../net/live.js';
import { t as tr } from '../../i18n/index.js';
import { AGENTS } from './task-guide.js';

const q = () => (TOKEN ? `?k=${encodeURIComponent(TOKEN)}` : '');
const STEP_COUNT = 6;
let sheet = null, timer = null;

function close() { clearInterval(timer); timer = null; sheet?.remove(); sheet = null; }

function card(v) {
  const box = el('div', 'zc-video-card'), bar = el('progress');
  bar.max = 100; bar.value = v.percent; bar.setAttribute('aria-label', tr('chat.video.progressOf', { idea: v.idea }));
  box.append(el('b', null, v.idea.length > 80 ? `${v.idea.slice(0, 80)}…` : v.idea), bar);
  if (v.state === 'done') {
    const watch = el('a', 'zc-task-tool', `▶ ${tr('chat.video.watch')}`); watch.href = `/api/videos/${v.id}/final.mp4${q()}`; watch.target = '_blank'; watch.rel = 'noopener';
    box.append(el('small', 'zc-task-note', `100% · ${tr('chat.video.done')}`), watch);
    return box;
  }
  const where = tr('chat.video.stepOf', { i: v.stepIndex + 1, n: STEP_COUNT, name: tr(`chat.video.steps.${v.step}`) });
  // minutes left only while it is really working: a stopped or stuck video has no finish time
  box.append(el('small', 'zc-task-note', [`${v.percent}%`, where, v.state === 'working' && tr('chat.video.left', { n: v.minutesLeft })].filter(Boolean).join(' · ')));
  if (v.state === 'failed') box.append(el('small', 'zc-video-bad', tr('chat.video.failed', { note: v.note || '?' })));
  else if (v.state === 'stalled') box.append(el('small', 'zc-video-bad', tr('chat.video.stalled')));
  else if (v.note) box.append(el('small', 'zc-task-note', v.note));
  return box;
}

export async function openVideoSheet(host) {
  close();
  sheet = el('div', 'zc-task zc-video'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', tr('chat.video.title'));
  const head = el('div', 'zc-task-head'), x = el('button', 'zc-ib'); x.type = 'button'; x.title = tr('chat.close'); x.append(icon('x'));
  x.addEventListener('click', close);
  head.append(el('b', null, `🎬 ${tr('chat.video.title')}`), x);
  sheet.append(head); host.append(sheet);
  const r = await fetch(`/api/videos${q()}`).then((res) => res.json()).catch(() => null);
  if (!sheet) return;
  if (!r?.ok) { sheet.append(el('p', 'zc-task-note', tr('drawer.unreachable'))); return; }
  const { setup } = r;

  // 1. what it is about
  const idea = el('textarea', 'zc-task-in'); idea.rows = 3; idea.maxLength = 1000; idea.placeholder = tr('chat.video.placeholder');
  idea.setAttribute('aria-label', tr('chat.video.step1'));
  idea.addEventListener('keydown', (e) => e.stopPropagation());

  // 2. which AI makes it: only the ones that can run every step can be picked; the others say why not
  let agent = 'claude';
  const agents = el('div', 'zc-guide-agents');
  for (const a of AGENTS) {
    const can = setup.agents[a.id]?.ok, b = el('button', `zc-guide-agent${a.id === agent ? ' is-on is-best' : ''}`); b.type = 'button';
    b.disabled = !can; b.setAttribute('aria-pressed', String(a.id === agent));
    b.append(el('b', null, a.name), el('span', 'zc-guide-star', `⭐ ${tr('chat.video.recommended')}`),
      el('small', null, can ? tr(`chat.video.agents.${a.key}`) : tr(`chat.video.cant.${setup.agents[a.id].why}`)));
    b.addEventListener('click', () => { agent = a.id; for (const c of agents.children) { c.classList.toggle('is-on', c === b); c.setAttribute('aria-pressed', String(c === b)); } });
    agents.append(b);
  }

  // 3. what is ready on this computer
  const checks = el('ul', 'zc-video-checks');
  const studio = setup.studio.controllable ? 'ready' : setup.studio.installed ? 'notControllable' : 'missing';
  checks.append(el('li', null, `${studio === 'ready' ? '✅' : '⚠️'} ${tr(`chat.video.studio.${studio}`)}`),
    el('li', null, `${setup.voice ? '✅' : '⚠️'} ${tr(`chat.video.voice.${setup.voice ? 'ready' : 'missing'}`)}`),
    el('li', null, `${setup.kit ? '✅' : '❌'} ${tr(`chat.video.kit.${setup.kit ? 'ready' : 'missing'}`)}`));

  // Studio can't be used: say why it would be better, and ask before making it without
  const ask = el('div', 'zc-video-ask'); ask.hidden = true; ask.setAttribute('role', 'alertdialog');
  const yes = el('button', 'zc-task-go', tr('chat.video.studio.yes')), no = el('button', 'zc-task-tool', tr('chat.video.studio.no'));
  yes.type = no.type = 'button';
  ask.append(el('b', null, tr(setup.studio.installed ? 'chat.video.studio.askInstalled' : 'chat.video.studio.askMissing')),
    el('p', 'zc-task-note', tr('chat.video.studio.why')), yes, no);

  const go = el('button', 'zc-task-go', tr('chat.video.make')); go.type = 'button';
  const sync = () => { go.disabled = idea.value.trim().length < 3 || !setup.kit; };
  idea.addEventListener('input', sync);
  const start = async (withStudio) => {
    ask.hidden = true; go.hidden = false; go.disabled = true; go.textContent = tr('chat.video.starting');
    const res = await fetch(`/api/videos${q()}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idea: idea.value, agent, withStudio }) })
      .then((x) => x.json()).catch(() => null);
    go.textContent = tr('chat.video.make');
    if (res?.ok) { toast(tr('chat.video.started'), 5000); idea.value = ''; refresh(); } else toast(res?.message || tr('drawer.unreachable'), 6000);
    sync();
  };
  go.addEventListener('click', () => { if (setup.studio.controllable) start(true); else { ask.hidden = false; go.hidden = true; yes.focus(); } });
  yes.addEventListener('click', () => start(false));
  no.addEventListener('click', () => { ask.hidden = true; go.hidden = false; go.focus(); });

  // your videos: % · step i/6 · minutes left, refreshed every 3 s while the sheet is open
  const list = el('div', 'zc-video-list');
  const draw = (items) => list.replaceChildren(el('small', 'zc-task-h', tr('chat.video.list')), ...(items.length ? items.map(card) : [el('p', 'zc-task-note', tr('chat.video.none'))]));
  const refresh = async () => {
    const data = await fetch(`/api/videos${q()}`).then((res) => res.json()).catch(() => null);
    if (sheet && data?.ok) draw(data.videos);
  };
  draw(r.videos);

  const step = (key) => el('small', 'zc-task-h', tr(`chat.video.${key}`));
  sheet.append(step('step1'), idea, step('step2'), agents, step('step3'), checks, go, ask, list);
  sync(); timer = setInterval(refresh, 3000);
  setTimeout(() => idea.focus({ preventScroll: true }), 50);
}
