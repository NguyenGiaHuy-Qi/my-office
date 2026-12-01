// /api/antigravity/* — loopback-only, token-authorized. State-changing calls also need same-origin + JSON body,
// matching the other office routes. Claude Code (or any local agent) delegates work by POSTing here.
import { BEST_AVAILABLE, DEFAULT_RANK, selectModel } from './model-selection.mjs';
import { pickFolder as defaultPickFolder } from './folder-picker.mjs';
import { fileURLToPath } from 'node:url';

// a pipeline started without a project folder works on My Office itself
const OFFICE_ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

const CODE_STATUS = {
  notFound: 404,
  busy: 409,
  worktreeBusy: 409,
  closed: 409,
  badState: 409,
  modelUnavailable: 409,
  approvalRequired: 428,
  unsupported: 501,
  noCli: 503,
  noApp: 503,
  noModels: 503,
};

export async function handleAntigravityRoutes(req, res, { url, provider, pipeline, modelConfig = null, models = null, pickFolder = defaultPickFolder, defaultDir = OFFICE_ROOT, isLoopback = () => true, sameOriginOf = () => true, authorized = () => true, readJson = async () => ({}), json } = {}) {
  const p = url.pathname, m = req.method;
  if (!p.startsWith('/api/antigravity')) return false;
  if (!authorized(req, url) || !isLoopback(req)) { json(res, 403, { ok: false, error: 'forbidden' }); return true; }
  if (m === 'POST' && (!sameOriginOf(req) || !String(req.headers['content-type'] || '').startsWith('application/json'))) { json(res, 403, { ok: false, error: 'forbidden' }); return true; }
  const body = m === 'POST' ? (await readJson(req, 1_000_000).catch(() => null)) || {} : {};
  const ok = (data) => { json(res, 200, { ok: true, ...data }); return true; };
  try {
    if (m === 'GET' && p === '/api/antigravity/health') return ok({ health: await provider.healthCheck({ fresh: url.searchParams.get('fresh') === '1' }), detect: provider.detect() });
    if (m === 'GET' && p === '/api/antigravity/models') {
      const rawIds = typeof models === 'function' ? await models() : (await provider?.healthCheck?.())?.auth?.modelIds;
      const ids = Array.isArray(rawIds) ? rawIds : [];
      const config = modelConfig ? modelConfig.get() : { default: BEST_AVAILABLE, rank: [...DEFAULT_RANK] };
      let best = null;
      try { best = selectModel({ requested: BEST_AVAILABLE, available: ids, rank: config.rank }).resolved; } catch { best = null; }
      return ok({ models: ids, config, best });
    }
    if (m === 'POST' && p === '/api/antigravity/models') {
      if (!modelConfig) throw Object.assign(new Error('Model configuration is not available.'), { code: 'badModelConfig' });
      return ok({ config: modelConfig.set({ default: body.default, rank: body.rank }) });
    }
    if (m === 'GET' && p === '/api/antigravity/sessions') return ok({ sessions: provider.listSessions({ limit: Math.min(Number(url.searchParams.get('limit')) || 50, 200), status: url.searchParams.get('status') || null }) });
    if (m === 'POST' && p === '/api/antigravity/tasks') {
      const s = await provider.executeTask({ ...pick(body, ['prompt', 'dir', 'profile', 'mode', 'model', 'timeoutMs', 'title']), source: body.source || 'api', wait: body.wait === true });
      return ok({ session: body.wait === true ? { ...provider.getTaskStatus(s.id), output: provider.getTaskOutput(s.id) } : provider.getTaskStatus(s.id) });
    }
    if (m === 'POST' && p === '/api/antigravity/sessions') return ok({ session: provider.getTaskStatus((await provider.createSession({ ...pick(body, ['dir', 'profile', 'mode', 'model', 'title', 'timeoutMs']), source: body.source || 'api' })).id) });
    const sm = p.match(/^\/api\/antigravity\/sessions\/(agy_[0-9a-f-]{36})(?:\/(output|files|logs|resume|cancel|close))?$/);
    if (sm) {
      const [, id, sub] = sm;
      if (m === 'GET' && !sub) return ok({ session: provider.getSession(id) });
      if (m === 'GET' && sub === 'output') return ok({ output: provider.getTaskOutput(id) });
      if (m === 'GET' && sub === 'files') return ok({ changes: await provider.getFileChanges(id) });
      if (m === 'GET' && sub === 'logs') return ok({ logs: provider.collectLogs(id, { limit: Math.min(Number(url.searchParams.get('limit')) || 200, 400) }) });
      if (m === 'POST' && sub === 'resume') { await provider.resumeSession(id, { prompt: body.prompt, wait: body.wait === true }); return ok({ session: provider.getTaskStatus(id), output: body.wait === true ? provider.getTaskOutput(id) : undefined }); }
      if (m === 'POST' && sub === 'cancel') return ok({ cancelled: provider.cancelTask(id) });
      if (m === 'POST' && sub === 'close') return ok({ session: provider.closeSession(id) });
    }
    if (m === 'GET' && p === '/api/antigravity/permissions') return ok({ pending: provider.permissions.listPending(), history: provider.permissions.history().slice(0, 50) });
    const pm = p.match(/^\/api\/antigravity\/permissions\/([0-9a-f-]{36})$/);
    if (m === 'POST' && pm) return ok({ answered: provider.permissions.respond(pm[1], body.decision === 'allow' ? 'allow' : 'reject') });
    if (m === 'GET' && p === '/api/antigravity/remote-control') return ok({ remoteControl: await provider.remoteControlStatus() });
    if (m === 'POST' && p === '/api/antigravity/remote-control/start') return ok(await provider.remoteControlStart({ approved: body.approved === true, name: body.name || null, sessionScoped: body.sessionScoped !== false }));
    if (m === 'POST' && p === '/api/antigravity/remote-control/stop') return ok(await provider.remoteControlStop({ approved: body.approved === true }));
    if (m === 'POST' && p === '/api/antigravity/app/open') return ok(await provider.openApp());
    if (m === 'POST' && p === '/api/antigravity/pick-folder') return ok(await pickFolder({ initial: body.initial }));
    if (pipeline) {
      if (m === 'GET' && p === '/api/antigravity/pipelines') return ok({ pipelines: pipeline.list() });
      if (m === 'POST' && p === '/api/antigravity/pipelines') {
        const r = pipeline.start({
          ...pick(body, [
            'masterTask', 'dir', 'subtasks', 'title', 'kind', 'acceptanceCriteria',
            'model', 'testCommand', 'buildCommand', 'regressionCommand',
            'maxCorrections', 'parallel', 'profile',
          ]),
          dir: String(body.dir || '').trim() || defaultDir,
          wait: body.wait === true,
        });
        return ok({ pipeline: await r });
      }
      const pp = p.match(/^\/api\/antigravity\/pipelines\/(pipe_[0-9a-f-]{36})(?:\/(decision|resume))?$/);
      if (pp && m === 'GET' && !pp[2]) { const x = pipeline.get(pp[1]); if (!x) throw Object.assign(new Error('Pipeline not found.'), { code: 'notFound' }); return ok({ pipeline: x }); }
      if (pp && m === 'POST' && pp[2] === 'decision') return ok({ pipeline: pipeline.decide(pp[1], { decision: body.decision, note: body.note }) });
      if (pp && m === 'POST' && pp[2] === 'resume') return ok({ pipeline: await pipeline.resume(pp[1], { wait: body.wait === true }) });
    }
    json(res, 404, { ok: false, error: 'not_found' });
  } catch (e) {
    json(res, CODE_STATUS[e.code] || (e.code ? 400 : 500), { ok: false, code: e.code || 'error', error: e.message });
  }
  return true;
}

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
