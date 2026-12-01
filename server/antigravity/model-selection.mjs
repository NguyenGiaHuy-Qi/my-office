// Antigravity model selection and ranking config.
// agy 1.5.19 exposes model ids and labels only (no capability API), so BEST_AVAILABLE picks the highest-ranked
// model present in `agy models`, and user-requested models are never silently substituted.
import fs from 'node:fs';
import path from 'node:path';

export const BEST_AVAILABLE = 'BEST_AVAILABLE';

export const DEFAULT_RANK = [
  'gemini-4-hydrogen-xhigh',
  'gemini-4-hydrogen-high',
  'claude-opus-4-6-thinking',
  'gemini-4-hydrogen-medium',
  'claude-sonnet-4-6',
  'gemini-4-hydrogen-low',
  'gemini-3.8-flash-high',
  'gpt-oss-120b-medium',
  'gemini-3.8-flash-medium',
  'gemini-3.8-flash-low',
];

const MODEL_ID_RE = /^[\w.-]{1,80}$/;
const BASE_LIMITATION = 'agy exposes model ids and labels only; BEST_AVAILABLE follows the configured ranking (model family, then reasoning-effort tier), not a capability API.';

const isModelId = (v) => typeof v === 'string' && MODEL_ID_RE.test(v);
const badConfig = (msg) => Object.assign(new Error(msg), { code: 'badModelConfig' });

export function createModelConfig({ file } = {}) {
  let state = { default: BEST_AVAILABLE, rank: [...DEFAULT_RANK] };

  if (file) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      const def = saved?.default === BEST_AVAILABLE || isModelId(saved?.default) ? saved.default : BEST_AVAILABLE;
      const rnk = Array.isArray(saved?.rank) && saved.rank.length <= 30 && saved.rank.every(isModelId) ? [...saved.rank] : [...DEFAULT_RANK];
      state = { default: def, rank: rnk };
    } catch { /* first run or unreadable config */ }
  }

  function flush(next) {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, file);
  }

  return {
    get: () => ({ default: state.default, rank: [...state.rank] }),
    set(input) {
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw badConfig('Model config must be an object.');
      const { default: def, rank } = input;
      if (def === undefined && rank === undefined) throw badConfig('Provide default or rank.');
      let nextDefault = state.default;
      if (def !== undefined) {
        if (def !== BEST_AVAILABLE && !isModelId(def)) throw badConfig('Invalid default model id.');
        nextDefault = def;
      }
      let nextRank = state.rank;
      if (rank !== undefined) {
        if (!Array.isArray(rank) || rank.length > 30 || !rank.every(isModelId)) throw badConfig('rank must be an array of up to 30 valid model ids.');
        nextRank = [...rank];
      }
      state = { default: nextDefault, rank: nextRank };
      flush(state);
      return { default: state.default, rank: [...state.rank] };
    },
  };
}

export function selectModel({ requested, available, rank = DEFAULT_RANK } = {}) {
  const avail = Array.isArray(available) ? available.filter((x) => typeof x === 'string' && x) : [];
  const rnk = Array.isArray(rank) ? [...rank] : [...DEFAULT_RANK];
  const req = typeof requested === 'string' ? requested.trim() : '';
  const limitations = [BASE_LIMITATION];

  if (!req || req === BEST_AVAILABLE) {
    if (!avail.length) throw Object.assign(new Error('No Antigravity models are available.'), { code: 'noModels' });
    let resolved = rnk.find((id) => avail.includes(id));
    if (!resolved) {
      resolved = avail[0];
      limitations.push('No ranked model is available; used the first model agy lists');
    }
    return { requested: req || BEST_AVAILABLE, resolved, source: 'default', available: [...avail], rank: rnk, limitations };
  }

  if (!avail.includes(req)) {
    throw Object.assign(
      new Error(`Requested model '${req}' is not available. Available models: ${avail.length ? avail.join(', ') : '(none)'}.`),
      { code: 'modelUnavailable' },
    );
  }
  return { requested: req, resolved: req, source: 'user', available: [...avail], rank: rnk, limitations };
}
