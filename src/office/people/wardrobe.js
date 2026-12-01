// Wardrobe storage (localStorage key 'office-wardrobe'): custom presets, per-project assignments, and user avatar selection.
import { ACCESSORIES, BOTTOMS, HAIR_STYLES, HANDBAGS, IRIS_COLORS, OUTFITS, PATTERNS, SHOES, SKIN_TONES, SOCKS } from './chibi-rig.js';
import { skillById } from './skills.js';

const KEY = 'office-wardrobe';
const MAX_PRESETS = 50;
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const GENDERS = ['male', 'female'];
const COLOR_KEYS = ['shirt', 'pants', 'shoes', 'hair', 'tie', 'trim', 'apron', 'handbagColor', 'patternColor', 'phone', 'collar'];
const cleanSkill = (id) => (typeof id === 'string' && skillById(id) ? id : null);

export const SECRETARY_LOOK = Object.freeze({
  gender: 'female',
  outfit: 'blouse',
  collar: '#1E1E22',
  pattern: 'dots',
  patternColor: '#1E1E22',
  style: 'long',
  acc: 'glasses',
  skin: '#F7CBAA',
  iris: '#3A2E28',
  shirt: '#FAF8F4',
  bottom: 'skirt',
  pants: '#1B1B1F',
  socks: 'ruffle',
  shoe: 'maryjane',
  shoes: '#1B1D22',
  hair: '#221B18',
  handbag: 'crescent',
  handbagColor: '#1C1D22',
  phone: '#F3C6D4',
});

export const BUILTIN_LOOKS = Object.freeze([
  Object.freeze({ id: 'builtin:secretary', name: 'Thư ký', builtin: true, skill: 'bazi', cfg: SECRETARY_LOOK }),
  Object.freeze({
    id: 'builtin:office-f',
    name: 'Nữ công sở',
    builtin: true,
    cfg: Object.freeze({
      gender: 'female', outfit: 'office', style: 'wavy', acc: null, skin: '#F7CBAA', iris: '#5B3A24',
      shirt: '#D97757', pants: '#2B303A', shoes: '#1E2026', hair: '#2D221D',
      bottom: 'skirt', socks: 'none', shoe: 'heels', handbag: 'tote', handbagColor: '#5C3A28',
    }),
  }),
  Object.freeze({
    id: 'builtin:office-m',
    name: 'Nam công sở',
    builtin: true,
    cfg: Object.freeze({
      gender: 'male', outfit: 'suit', style: 'sidepart', acc: 'glasses', skin: '#F2BE98', iris: '#3A2E28',
      shirt: '#2B3A55', pants: '#262B35', shoes: '#1B1B1E', hair: '#25252B', tie: '#B5323A',
      bottom: 'pants', socks: 'none', shoe: 'loafer', handbag: 'none',
    }),
  }),
  Object.freeze({
    id: 'builtin:casual-m',
    name: 'Nam năng động',
    builtin: true,
    cfg: Object.freeze({
      gender: 'male', outfit: 'denim', style: 'spiky', acc: null, skin: '#E6AC82', iris: '#5B3A24',
      shirt: '#3B6396', pants: '#343A46', shoes: '#FFFFFF', hair: '#1E1E24',
      bottom: 'pants', socks: 'none', shoe: 'sneaker', handbag: 'none',
    }),
  }),
  Object.freeze({
    id: 'builtin:aodai-f',
    name: 'Áo dài truyền thống',
    builtin: true,
    cfg: Object.freeze({
      gender: 'female', outfit: 'aodai', style: 'long', acc: null, skin: '#F9D6BE', iris: '#3A2E28',
      shirt: '#E05A6D', pants: '#FAF8F4', shoes: '#1E2026', hair: '#1E1E24',
      bottom: 'pants', socks: 'none', shoe: 'heels', handbag: 'none',
    }),
  }),
]);

const builtinById = (id) => BUILTIN_LOOKS.find((p) => p.id === id) || null;
const hasPresetId = (presets, id) => (presets || []).some((p) => p.id === id) || !!builtinById(id);

let seq = 0;

export function emptyStore() {
  return { version: 1, presets: [], assign: {}, me: null };
}

export function cleanCfg(cfg) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return {};
  const out = {};
  if (GENDERS.includes(cfg.gender)) out.gender = cfg.gender;
  if (OUTFITS.includes(cfg.outfit)) out.outfit = cfg.outfit;
  if (HAIR_STYLES.includes(cfg.style)) out.style = cfg.style;
  if (BOTTOMS.includes(cfg.bottom)) out.bottom = cfg.bottom;
  if (SOCKS.includes(cfg.socks)) out.socks = cfg.socks;
  if (SHOES.includes(cfg.shoe)) out.shoe = cfg.shoe;
  if (HANDBAGS.includes(cfg.handbag)) out.handbag = cfg.handbag;
  if (PATTERNS.includes(cfg.pattern)) out.pattern = cfg.pattern;
  if (cfg.acc === null) out.acc = null;
  else if (ACCESSORIES.includes(cfg.acc)) out.acc = cfg.acc;
  if (SKIN_TONES.includes(cfg.skin)) out.skin = cfg.skin;
  if (IRIS_COLORS.includes(cfg.iris)) out.iris = cfg.iris;
  for (const k of COLOR_KEYS) {
    if (typeof cfg[k] === 'string' && HEX6.test(cfg[k])) out[k] = cfg[k];
  }
  return out;
}

export function parseStore(text) {
  if (!text || typeof text !== 'string') return emptyStore();
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return emptyStore();
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1 || !Array.isArray(raw.presets)) {
    return emptyStore();
  }
  const presets = [];
  const seen = new Set();
  for (const item of raw.presets) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 40) : '';
    if (!id || !name || seen.has(id) || builtinById(id)) continue;
    seen.add(id);
    presets.push({ id, name, cfg: cleanCfg(item.cfg), skill: cleanSkill(item.skill) });
    if (presets.length >= MAX_PRESETS) break;
  }
  const assignMap = {};
  if (raw.assign && typeof raw.assign === 'object' && !Array.isArray(raw.assign)) {
    for (const [proj, pid] of Object.entries(raw.assign)) {
      if (proj && typeof pid === 'string' && hasPresetId(presets, pid)) assignMap[proj] = pid;
    }
  }
  const me = typeof raw.me === 'string' && hasPresetId(presets, raw.me) ? raw.me : null;
  return { version: 1, presets, assign: assignMap, me };
}

function pruneRefs(presets, assignMap, me) {
  const nextAssign = {};
  for (const [k, v] of Object.entries(assignMap || {})) {
    if (hasPresetId(presets, v)) nextAssign[k] = v;
  }
  return { version: 1, presets, assign: nextAssign, me: hasPresetId(presets, me) ? me : null };
}

export function savePreset(store, { id = null, name, cfg, skill = null }) {
  const cur = store && typeof store === 'object' ? store : emptyStore();
  const cleanName = String(name ?? '').trim().slice(0, 40) || 'Mẫu mới';
  const cleaned = cleanCfg(cfg);
  const cleanedSkill = cleanSkill(skill);
  const existing = [...(cur.presets || [])];
  const idx = id && !builtinById(id) ? existing.findIndex((p) => p.id === id) : -1;
  let next;
  if (idx >= 0) {
    existing[idx] = { id, name: cleanName, cfg: cleaned, skill: cleanedSkill };
    next = existing;
  } else {
    const newId = `p${Date.now().toString(36)}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    next = [...existing, { id: newId, name: cleanName, cfg: cleaned, skill: cleanedSkill }].slice(-MAX_PRESETS);
  }
  return pruneRefs(next, cur.assign, cur.me);
}

export function deletePreset(store, id) {
  const cur = store && typeof store === 'object' ? store : emptyStore();
  if (builtinById(id)) return pruneRefs([...(cur.presets || [])], cur.assign, cur.me);
  const presets = (cur.presets || []).filter((p) => p.id !== id);
  const assignMap = {};
  for (const [k, v] of Object.entries(cur.assign || {})) {
    if (v !== id) assignMap[k] = v;
  }
  return {
    version: 1,
    presets,
    assign: assignMap,
    me: cur.me === id ? null : (cur.me || null),
  };
}

export function assign(store, name, presetId) {
  const cur = store && typeof store === 'object' ? store : emptyStore();
  if (!name || typeof name !== 'string') return cur;
  const assignMap = { ...(cur.assign || {}) };
  if (!presetId) {
    delete assignMap[name];
  } else if (hasPresetId(cur.presets, presetId)) {
    assignMap[name] = presetId;
  }
  return { version: 1, presets: [...(cur.presets || [])], assign: assignMap, me: cur.me || null };
}

export function setMe(store, presetId) {
  const cur = store && typeof store === 'object' ? store : emptyStore();
  const valid = presetId && hasPresetId(cur.presets, presetId) ? presetId : null;
  return { version: 1, presets: [...(cur.presets || [])], assign: { ...(cur.assign || {}) }, me: valid };
}

export function presetFor(store, projectName) {
  if (!store || !projectName) return null;
  const pid = store.assign?.[projectName];
  if (!pid) return null;
  return store.presets?.find((p) => p.id === pid) || builtinById(pid);
}

export function mePreset(store) {
  if (!store?.me) return null;
  return store.presets?.find((p) => p.id === store.me) || builtinById(store.me);
}

export function load() {
  try {
    if (typeof localStorage === 'undefined') return emptyStore();
    return parseStore(localStorage.getItem(KEY) || '');
  } catch {
    return emptyStore();
  }
}

export function save(store) {
  const clean = pruneRefs(store?.presets || [], store?.assign || {}, store?.me || null);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(clean));
  } catch { /* storage blocked */ }
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('office:wardrobe'));
    }
  } catch { /* ignore */ }
  return clean;
}
