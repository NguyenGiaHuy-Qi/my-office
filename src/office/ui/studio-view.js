// Character Studio ("Xưởng nhân vật") UI: interactive 3D outfit designer, gallery, and wardrobe presets.
import { state } from '../core/state.js';
import { needWorld } from '../core/world-boot.js';
import {
  ACCESSORIES,
  BOTTOMS,
  HAIR_BY_GENDER,
  HAIR_STYLES,
  HANDBAGS,
  IRIS_COLORS,
  OUTFITS,
  OUTFITS_BY_GENDER,
  PATTERNS,
  SHOES,
  SKIN_TONES,
  SOCKS,
} from '../people/chibi-rig.js';
import { HAIRS, sessions, workers } from '../people/workers.js';
import { SKILLS, skillById } from '../people/skills.js';
import * as wardrobe from '../people/wardrobe.js';
import { toast } from './activity.js';
import { createPreview } from './chibi-preview.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formatSkillBadge = (id) => {
  const sk = skillById(id);
  return sk ? `✦ ${sk.name}${sk.status === 'planned' ? ' · sắp có' : ''}` : '';
};
const $ = (id) => document.getElementById(id);

const OUTFIT_LABELS = {
  hoodie: 'Hoodie',
  shirt: 'Sơ mi',
  suit: 'Vest',
  polo: 'Polo',
  aodai: 'Áo dài',
  bomber: 'Bomber',
  apron: 'Tạp dề',
  blouse: 'Áo kiểu',
  dress: 'Váy liền',
  office: 'Công sở',
  tshirt: 'Áo thun',
  sweater: 'Áo len',
  denim: 'Áo jean',
  cardigan: 'Cardigan',
};

const STYLE_LABELS = {
  plain: 'Tự nhiên',
  bob: 'Tóc bob',
  spiky: 'Tóc dựng',
  ponytail: 'Đuôi ngựa',
  bun: 'Tóc búi',
  curly: 'Tóc xoăn',
  long: 'Tóc dài',
  wavy: 'Uốn sóng',
  sidepart: 'Rẽ ngôi',
  buzz: 'Húi cua',
};

const GENDER_OPTIONS = [
  ['male', 'Nam'],
  ['female', 'Nữ'],
];

const BOTTOM_LABELS = {
  pants: 'Quần dài',
  shorts: 'Quần đùi',
  skirt: 'Chân váy',
  pleated: 'Váy xếp ly',
  pencil: 'Váy bút chì',
};

const SOCKS_LABELS = {
  none: 'Không',
  ankle: 'Cổ ngắn',
  ruffle: 'Nhún bèo',
  knee: 'Cao gối',
};

const SHOE_LABELS = {
  sneaker: 'Sneaker',
  maryjane: 'Mary Jane',
  loafer: 'Loafer',
  heels: 'Cao gót',
};

const HANDBAG_LABELS = {
  none: 'Không',
  crescent: 'Bán nguyệt',
  tote: 'Túi tote',
};

const PATTERN_LABELS = {
  none: 'Trơn',
  dots: 'Chấm bi',
  stripes: 'Kẻ sọc',
  check: 'Ca-rô',
};

const GENDER_STARTERS = {
  male: {
    gender: 'male',
    outfit: 'shirt',
    bottom: 'pants',
    shoe: 'sneaker',
    style: 'plain',
    socks: 'none',
    handbag: 'none',
    pattern: 'none',
    shirt: '#5F8FD8',
    pants: '#3A4150',
    shoes: '#2D2A2E',
  },
  female: {
    gender: 'female',
    outfit: 'blouse',
    collar: '#1E1E22',
    pattern: 'dots',
    patternColor: '#1E1E22',
    shirt: '#FAF8F4',
    bottom: 'skirt',
    pants: '#1B1B1F',
    socks: 'ruffle',
    shoe: 'maryjane',
    shoes: '#1B1D22',
    style: 'long',
    handbag: 'crescent',
    handbagColor: '#1C1D22',
  },
};

function hexLum(hex) {
  const s = String(hex || '').replace('#', '');
  if (s.length !== 6) return 0.5;
  const r = parseInt(s.slice(0, 2), 16) / 255;
  const g = parseInt(s.slice(2, 4), 16) / 255;
  const b = parseInt(s.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrastColor = (hex) => (hexLum(hex) > 0.45 ? '#1E1E22' : '#F4F1EA');

const ACC_OPTIONS = [
  ['', 'Không'],
  ['headphones', 'Tai nghe'],
  ['glasses', 'Kính'],
  ['beanie', 'Mũ len'],
  ['cap', 'Mũ lưỡi trai'],
];

const LOOK_OPTIONS = [
  ['toy', 'A · Đồ chơi'],
  ['pixar', 'B · Pixar'],
];

const ALL_COLORS = ['#5F8FD8', '#E8742A', '#2A9D8F', '#8C4FA8', '#D64550', '#C9A227', '#3B4252', '#F4F1EA', '#2B2F36', '#FAF8F4'];

let drawer = null;
let tab = 'design';
let preview = null;
let rafId = 0;
let queueToken = 0;
let lastFrameMs = 0;
let rotY = 0.42;
let spinning = true;
let dragging = false;
let dragX = 0;
let anim = 'idle';
let pantsTouched = false;
let editingName = '';
let selectedSkill = null;
let cfg = null;

function defaultCfg() {
  return {
    look: state.LOOK || 'pixar',
    gender: 'male',
    outfit: 'hoodie',
    collar: '#1E1E22',
    bottom: 'pants',
    socks: 'none',
    shoe: 'sneaker',
    handbag: 'none',
    handbagColor: '#1C1D22',
    pattern: 'none',
    patternColor: '#1E1E22',
    phone: '#1C1F25',
    style: 'plain',
    acc: null,
    skin: SKIN_TONES[0],
    iris: IRIS_COLORS[0],
    shirt: '#5F8FD8',
    pants: '#3A4150',
    shoes: '#2D2A2E',
    hair: HAIRS[0],
    tie: '#B5323A',
    trim: '#2B2F36',
    apron: '#C9A27E',
  };
}

function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  lastFrameMs = 0;
}

function stopQueue() {
  queueToken += 1;
}

function startLoop() {
  if (rafId || !preview || !drawer || drawer.hidden || tab !== 'design' || document.visibilityState === 'hidden') return;
  const step = (now) => {
    rafId = 0;
    if (!preview || !drawer || drawer.hidden || tab !== 'design' || document.visibilityState === 'hidden') return;
    const dt = lastFrameMs ? Math.min(0.1, (now - lastFrameMs) / 1000) : 0.016;
    lastFrameMs = now;
    if (spinning && !dragging) rotY += dt * 0.7;
    preview.render(rotY, now / 1000, anim);
    rafId = requestAnimationFrame(step);
  };
  lastFrameMs = 0;
  rafId = requestAnimationFrame(step);
}

function renderControlMarkup() {
  const host = $('studio-controls');
  if (!host) return;
  const sw = (attr, list, labelPrefix) => list.map((c, i) => `
    <button type="button" class="studio-swatch" data-${attr}="${esc(c)}" style="--sw:${esc(c)}" title="${esc(`${labelPrefix} ${i + 1}`)}" aria-label="${esc(`${labelPrefix} ${i + 1}`)}" aria-pressed="false"></button>
  `).join('');

  host.innerHTML = `
    <div class="studio-sec studio-sec--split">
      <div>
        <b>Giới tính</b>
        <div class="studio-chips">${GENDER_OPTIONS.map(([k, lbl]) => `<button type="button" class="btn btn--sm" data-st-gender="${esc(k)}" aria-pressed="false">${esc(lbl)}</button>`).join('')}</div>
      </div>
      <div>
        <b>Kiểu dáng (Look)</b>
        <div class="studio-chips">${LOOK_OPTIONS.map(([k, lbl]) => `<button type="button" class="btn btn--sm" data-st-look="${esc(k)}" aria-pressed="false">${esc(lbl)}</button>`).join('')}</div>
      </div>
    </div>

    <div class="studio-sec">
      <b>Áo / Trang phục</b>
      <div class="studio-chips">${OUTFITS.map((k) => `<button type="button" class="btn btn--sm" data-st-outfit="${esc(k)}" aria-pressed="false">${esc(OUTFIT_LABELS[k] || k)}</button>`).join('')}</div>
    </div>

    <div class="studio-sec">
      <b>Quần / Váy</b>
      <div class="studio-chips">${BOTTOMS.map((k) => `<button type="button" class="btn btn--sm" data-st-bottom="${esc(k)}" aria-pressed="false">${esc(BOTTOM_LABELS[k] || k)}</button>`).join('')}</div>
    </div>

    <div class="studio-sec studio-sec--split">
      <div>
        <b>Tất</b>
        <div class="studio-chips">${SOCKS.map((k) => `<button type="button" class="btn btn--sm" data-st-socks="${esc(k)}" aria-pressed="false">${esc(SOCKS_LABELS[k] || k)}</button>`).join('')}</div>
      </div>
      <div>
        <b>Giày</b>
        <div class="studio-chips">${SHOES.map((k) => `<button type="button" class="btn btn--sm" data-st-shoe="${esc(k)}" aria-pressed="false">${esc(SHOE_LABELS[k] || k)}</button>`).join('')}</div>
      </div>
    </div>

    <div class="studio-sec studio-sec--split">
      <div>
        <b>Họa tiết vải</b>
        <div class="studio-chips">${PATTERNS.map((k) => `<button type="button" class="btn btn--sm" data-st-pattern="${esc(k)}" aria-pressed="false">${esc(PATTERN_LABELS[k] || k)}</button>`).join('')}</div>
      </div>
      <div>
        <b>Túi xách</b>
        <div class="studio-chips">${HANDBAGS.map((k) => `<button type="button" class="btn btn--sm" data-st-handbag="${esc(k)}" aria-pressed="false">${esc(HANDBAG_LABELS[k] || k)}</button>`).join('')}</div>
      </div>
    </div>

    <div class="studio-sec">
      <b>Kiểu tóc</b>
      <div class="studio-chips">${HAIR_STYLES.map((k) => `<button type="button" class="btn btn--sm" data-st-style="${esc(k)}" aria-pressed="false">${esc(STYLE_LABELS[k] || k)}</button>`).join('')}</div>
    </div>

    <div class="studio-sec">
      <b>Màu tóc</b>
      <div class="studio-swatch-row">
        ${sw('st-hair', HAIRS, 'Màu tóc')}
        <label class="studio-color-pill">Tuỳ chọn <input type="color" data-st-color="hair" aria-label="Màu tóc tuỳ chọn" value="${esc(cfg.hair)}" /></label>
      </div>
    </div>

    <div class="studio-sec">
      <b>Phụ kiện</b>
      <div class="studio-chips">${ACC_OPTIONS.map(([k, lbl]) => `<button type="button" class="btn btn--sm" data-st-acc="${esc(k)}" aria-pressed="false">${esc(lbl)}</button>`).join('')}</div>
    </div>

    <div class="studio-sec">
      <b>Màu sắc chi tiết</b>
      <div class="studio-colors">
        <label class="studio-color-field">Áo <input type="color" data-st-color="shirt" value="${esc(cfg.shirt)}" /></label>
        <label class="studio-color-field">Quần / Váy <input type="color" data-st-color="pants" value="${esc(cfg.pants)}" /></label>
        <label class="studio-color-field">Giày <input type="color" data-st-color="shoes" value="${esc(cfg.shoes)}" /></label>
        <label class="studio-color-field">Ốp ĐT <input type="color" data-st-color="phone" value="${esc(cfg.phone)}" /></label>
        <label class="studio-color-field" data-st-extra="patternColor" hidden>Họa tiết <input type="color" data-st-color="patternColor" value="${esc(cfg.patternColor)}" /></label>
        <label class="studio-color-field" data-st-extra="handbagColor" hidden>Túi xách <input type="color" data-st-color="handbagColor" value="${esc(cfg.handbagColor)}" /></label>
        <label class="studio-color-field" data-st-extra="blouse" hidden>Cổ áo <input type="color" data-st-color="collar" value="${esc(cfg.collar)}" /></label>
        <label class="studio-color-field" data-st-extra="suit" hidden>Cà vạt <input type="color" data-st-color="tie" value="${esc(cfg.tie)}" /></label>
        <label class="studio-color-field" data-st-extra="bomber" hidden>Bo viền <input type="color" data-st-color="trim" value="${esc(cfg.trim)}" /></label>
        <label class="studio-color-field" data-st-extra="apron" hidden>Tạp dề <input type="color" data-st-color="apron" value="${esc(cfg.apron)}" /></label>
      </div>
    </div>

    <div class="studio-sec studio-sec--split">
      <div>
        <b>Màu da</b>
        <div class="studio-swatch-row">${sw('st-skin', SKIN_TONES, 'Màu da')}</div>
      </div>
      <div>
        <b>Màu mắt</b>
        <div class="studio-swatch-row">${sw('st-iris', IRIS_COLORS, 'Màu mắt')}</div>
      </div>
    </div>

    <div class="studio-sec">
      <b>Kỹ năng</b>
      <select id="studio-skill" class="studio-skill-select" data-st-skill aria-label="Kỹ năng">
        <option value="">Không có</option>
        ${SKILLS.map((s) => `<option value="${esc(s.id)}">${esc(s.name + (s.status === 'planned' ? ' (sắp có)' : ''))}</option>`).join('')}
      </select>
    </div>
  `;
}

function syncControls() {
  const host = $('studio-controls');
  if (!host || !cfg) return;
  const press = (sel, key, cur) => {
    for (const b of host.querySelectorAll(sel)) b.setAttribute('aria-pressed', String(b.dataset[key] === cur));
  };
  press('[data-st-gender]', 'stGender', cfg.gender || 'male');
  press('[data-st-look]', 'stLook', cfg.look);
  press('[data-st-outfit]', 'stOutfit', cfg.outfit);
  press('[data-st-bottom]', 'stBottom', cfg.bottom || 'pants');
  press('[data-st-socks]', 'stSocks', cfg.socks || 'none');
  press('[data-st-shoe]', 'stShoe', cfg.shoe || 'sneaker');
  press('[data-st-pattern]', 'stPattern', cfg.pattern || 'none');
  press('[data-st-handbag]', 'stHandbag', cfg.handbag || 'none');
  press('[data-st-style]', 'stStyle', cfg.style);
  press('[data-st-acc]', 'stAcc', cfg.acc || '');
  press('[data-st-hair]', 'stHair', cfg.hair);
  press('[data-st-skin]', 'stSkin', cfg.skin);
  press('[data-st-iris]', 'stIris', cfg.iris);

  const allowedOutfits = OUTFITS_BY_GENDER[cfg.gender] || OUTFITS;
  const allowedStyles = HAIR_BY_GENDER[cfg.gender] || HAIR_STYLES;
  for (const b of host.querySelectorAll('[data-st-outfit]')) b.hidden = !allowedOutfits.includes(b.dataset.stOutfit);
  for (const b of host.querySelectorAll('[data-st-style]')) b.hidden = !allowedStyles.includes(b.dataset.stStyle);

  for (const inp of host.querySelectorAll('[data-st-color]')) {
    const k = inp.dataset.stColor;
    if (document.activeElement !== inp && cfg[k]) inp.value = cfg[k];
  }
  for (const row of host.querySelectorAll('[data-st-extra]')) {
    const ex = row.dataset.stExtra;
    if (ex === 'patternColor') row.hidden = !cfg.pattern || cfg.pattern === 'none';
    else if (ex === 'handbagColor') row.hidden = !cfg.handbag || cfg.handbag === 'none';
    else row.hidden = ex !== cfg.outfit;
  }
  const skSel = $('studio-skill');
  if (skSel) skSel.value = skillById(selectedSkill)?.id || '';
}

function applyDesignChange() {
  syncControls();
  if (preview) {
    preview.setCfg(cfg);
    if (tab === 'design' && !drawer.hidden) {
      preview.render(rotY, performance.now() / 1000, anim);
    }
  }
}

const MALE_GALLERY_CARDS = {
  hoodie: { shirt: '#3B82C4', pants: '#2B303A', shoes: '#262930' },
  shirt: { shirt: '#7FB3E6', pants: '#343D4B', shoe: 'loafer', shoes: '#2B2523' },
  suit: { shirt: '#2B3A55', pants: '#252B36', tie: '#C93B43', shoe: 'loafer', shoes: '#1B1B1E' },
  polo: { shirt: '#2E8B7B', pants: '#D8CFC0', shoe: 'sneaker', shoes: '#F4F1EA' },
  tshirt: { shirt: '#E8742A', pants: '#354052', shoe: 'sneaker', shoes: '#F4F1EA' },
  sweater: { shirt: '#8C4FA8', pants: '#2E3440', shoe: 'sneaker', shoes: '#2D2A2E' },
  denim: { shirt: '#4B6B94', pants: '#2B303A', shoe: 'sneaker', shoes: '#F4F1EA' },
  bomber: { shirt: '#4E6B4F', trim: '#1E2226', pants: '#2E3440', shoe: 'sneaker', shoes: '#1E2026' },
  apron: { shirt: '#FAF8F4', apron: '#C9986B', pants: '#2E3440', shoe: 'sneaker', shoes: '#2D2A2E' },
  aodai: { shirt: '#3B6FD4', pants: '#F4F1EA', shoe: 'loafer', shoes: '#1E2026' },
};

const FEMALE_GALLERY_CARDS = {
  blouse: {
    shirt: '#FAF8F4', collar: '#1E1E22', pattern: 'dots', patternColor: '#1E1E22',
    bottom: 'skirt', pants: '#1B1B1F', socks: 'ruffle', shoe: 'maryjane', shoes: '#1B1D22',
    handbag: 'crescent', handbagColor: '#1C1D22',
  },
  dress: { shirt: '#8C4FA8', bottom: 'skirt', pants: '#8C4FA8', shoe: 'heels', shoes: '#1E2026', handbag: 'crescent', handbagColor: '#1C1D22' },
  office: { shirt: '#D97757', bottom: 'pencil', pants: '#2B303A', shoe: 'heels', shoes: '#1E2026', handbag: 'tote', handbagColor: '#5C3A28' },
  cardigan: { shirt: '#E4A8B8', bottom: 'pleated', pants: '#343A46', socks: 'ankle', shoe: 'maryjane', shoes: '#1E2026', handbag: 'tote', handbagColor: '#E7DFD3' },
  tshirt: { shirt: '#5F8FD8', bottom: 'pleated', pants: '#F4F1EA', shoe: 'sneaker', shoes: '#F4F1EA' },
  sweater: { shirt: '#C9A27E', bottom: 'skirt', pants: '#2B303A', socks: 'knee', shoe: 'maryjane', shoes: '#1E2026' },
  polo: { shirt: '#2A9D8F', bottom: 'pleated', pants: '#F4F1EA', shoe: 'sneaker', shoes: '#F4F1EA' },
  hoodie: { shirt: '#E06D88', bottom: 'shorts', pants: '#2E3440', shoe: 'sneaker', shoes: '#F4F1EA' },
  denim: { shirt: '#4B6B94', bottom: 'skirt', pants: '#252A34', shoe: 'sneaker', shoes: '#F4F1EA' },
  bomber: { shirt: '#3B4252', trim: '#F4F1EA', bottom: 'pleated', pants: '#1E222B', shoe: 'sneaker', shoes: '#1E2026' },
  apron: { shirt: '#FAF8F4', apron: '#3E8E7E', bottom: 'skirt', pants: '#2E3440', shoe: 'sneaker', shoes: '#F4F1EA' },
  aodai: { shirt: '#E05A6D', bottom: 'pants', pants: '#F4F1EA', shoe: 'heels', shoes: '#1E2026' },
};

function galleryItemCfg(gender, outfit) {
  const base = {
    look: cfg?.look || state.LOOK || 'pixar',
    acc: null,
    skin: cfg?.skin || SKIN_TONES[0],
    iris: '#3A2E28',
    socks: 'none',
    handbag: 'none',
    handbagColor: '#1C1D22',
    pattern: 'none',
    patternColor: '#1E1E22',
    collar: '#1E1E22',
    tie: '#B5323A',
    trim: '#2B2F36',
    apron: '#C9A27E',
    phone: '#1C1F25',
  };
  if (gender === 'male') {
    return {
      ...base,
      gender: 'male',
      outfit,
      style: 'plain',
      hair: '#2B2623',
      bottom: 'pants',
      shoe: 'sneaker',
      shoes: '#2D2A2E',
      shirt: '#5F8FD8',
      pants: '#2E3440',
      ...(MALE_GALLERY_CARDS[outfit] || {}),
    };
  }
  return {
    ...base,
    gender: 'female',
    outfit,
    style: 'long',
    hair: '#221B18',
    bottom: 'pleated',
    shoe: 'sneaker',
    shoes: '#2D2A2E',
    shirt: '#D97757',
    pants: '#2B303A',
    ...(FEMALE_GALLERY_CARDS[outfit] || {}),
  };
}

function renderGallery() {
  const box = $('studio-gallery');
  if (!box || !preview) return;
  stopQueue();
  const tok = queueToken;

  const sections = [
    { key: 'male', title: 'Nam', items: OUTFITS_BY_GENDER.male },
    { key: 'female', title: 'Nữ', items: OUTFITS_BY_GENDER.female },
  ];
  const secBuiltin = wardrobe.BUILTIN_LOOKS.find((x) => x.id === 'builtin:secretary');
  const charCards = [
    { id: 'secretary', name: 'Thư ký', skill: secBuiltin?.skill || null, shotCfg: { look: cfg?.look || state.LOOK || 'pixar', ...wardrobe.SECRETARY_LOOK } },
  ];
  const queue = [];

  box.innerHTML = `${sections.map((sec) => `
    <section class="studio-gallery-section">
      <h3 class="studio-gallery-title">${esc(sec.title)}</h3>
      <div class="studio-gallery-grid">
        ${sec.items.map((k) => {
          const shotId = `${sec.key}:${k}`;
          queue.push({ id: shotId, shotCfg: galleryItemCfg(sec.key, k) });
          return `
            <button type="button" class="studio-card" data-st-pick-outfit="${esc(k)}" data-st-pick-gender="${esc(sec.key)}">
              <div class="studio-card-shot" data-shot="${esc(shotId)}"><span class="agy-muted">Đang vẽ…</span></div>
              <b>${esc(OUTFIT_LABELS[k] || k)}</b>
            </button>`;
        }).join('')}
      </div>
    </section>
  `).join('')}
    <section class="studio-gallery-section">
      <h3 class="studio-gallery-title">Nhân vật</h3>
      <div class="studio-gallery-grid">
        ${charCards.map((c) => {
          const shotId = `char:${c.id}`;
          const badge = formatSkillBadge(c.skill);
          queue.push({ id: shotId, shotCfg: c.shotCfg });
          return `
            <button type="button" class="studio-card" data-st-pick-preset="${esc(c.id)}">
              <div class="studio-card-shot" data-shot="${esc(shotId)}"><span class="agy-muted">Đang vẽ…</span></div>
              <b>${esc(c.name)}</b>
              ${badge ? `<span class="agy-pill is-skill">${esc(badge)}</span>` : ''}
            </button>`;
        }).join('')}
      </div>
    </section>`;

  let idx = 0;
  const next = () => {
    if (tok !== queueToken || !preview || !drawer || drawer.hidden || tab !== 'gallery') return;
    if (idx >= queue.length) return;
    const item = queue[idx++];
    const slot = [...box.querySelectorAll('[data-shot]')].find((el) => el.dataset.shot === item.id);
    if (slot) slot.replaceChildren(preview.snapshot(item.shotCfg, 0.42));
    if (idx < queue.length) requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
}

function projectNamesList(store) {
  const names = new Set();
  for (const s of sessions.values()) if (s?.name) names.add(s.name);
  for (const w of workers.values()) if (w?.cfg?.name) names.add(w.cfg.name);
  for (const p of Object.keys(store.assign || {})) if (p) names.add(p);
  return [...names].sort((a, b) => a.localeCompare(b));
}

function renderPresets() {
  const box = $('studio-presets');
  if (!box) return;
  stopQueue();
  const tok = queueToken;
  const store = wardrobe.load();
  const projects = projectNamesList(store);
  const allPresets = [...wardrobe.BUILTIN_LOOKS, ...store.presets];

  const assignedByPreset = new Map();
  for (const [proj, pid] of Object.entries(store.assign || {})) {
    if (!assignedByPreset.has(pid)) assignedByPreset.set(pid, []);
    assignedByPreset.get(pid).push(proj);
  }

  box.innerHTML = `<div class="studio-preset-list">${allPresets.map((p) => {
    const isMe = store.me === p.id;
    const isBuiltin = Boolean(p.builtin);
    const skillBadge = formatSkillBadge(p.skill);
    const assigned = assignedByPreset.get(p.id) || [];
    const optHtml = projects.length
      ? projects.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')
      : '<option value="">(Chưa có dự án nào)</option>';
    return `
      <div class="tools-section studio-preset-card" data-preset-card="${esc(p.id)}">
        <div class="studio-preset-thumb" data-preset-thumb="${esc(p.id)}"><span class="agy-muted">…</span></div>
        <div class="studio-preset-body">
          <div class="agy-card-head">
            <b>${esc(p.name)}</b>
            <span>
              ${isBuiltin ? '<span class="agy-pill is-builtin">Có sẵn</span>' : ''}
              ${p.cfg?.outfit ? `<span class="agy-pill">${esc(OUTFIT_LABELS[p.cfg.outfit] || p.cfg.outfit)}</span>` : ''}
              ${skillBadge ? `<span class="agy-pill is-skill">${esc(skillBadge)}</span>` : ''}
              ${isMe ? '<span class="agy-pill is-ok">Avatar của tôi</span>' : ''}
            </span>
          </div>
          <div class="dev-actions">
            <button type="button" class="btn btn--sm" data-st-act="edit" data-id="${esc(p.id)}">Sửa</button>
            <button type="button" class="btn btn--sm" data-st-act="me" data-id="${esc(p.id)}" aria-pressed="${isMe}">${isMe ? 'Bỏ dùng cho tôi' : 'Dùng cho tôi'}</button>
            ${isBuiltin ? '' : `<button type="button" class="btn btn--danger btn--sm" data-st-act="del" data-id="${esc(p.id)}">Xóa</button>`}
          </div>
          <div class="studio-assign-row">
            <select data-st-proj="${esc(p.id)}" aria-label="Chọn dự án để gán cho ${esc(p.name)}" ${projects.length ? '' : 'disabled'}>${optHtml}</select>
            <button type="button" class="btn btn--sm" data-st-act="assign" data-id="${esc(p.id)}" ${projects.length ? '' : 'disabled'}>Gán dự án</button>
          </div>
          ${assigned.length ? `
            <div class="studio-assigned-list">
              ${assigned.map((proj) => `<span class="studio-assign-chip">${esc(proj)} <button type="button" data-st-act="unassign" data-proj="${esc(proj)}">Bỏ gán</button></span>`).join('')}
            </div>
          ` : '<div class="agy-muted">Chưa gán cho dự án nào</div>'}
        </div>
      </div>`;
  }).join('')}</div>`;

  if (!preview) return;
  let idx = 0;
  const next = () => {
    if (tok !== queueToken || !preview || !drawer || drawer.hidden || tab !== 'presets') return;
    if (idx >= allPresets.length) return;
    const p = allPresets[idx++];
    const slot = [...box.querySelectorAll('[data-preset-thumb]')].find((el) => el.dataset.presetThumb === p.id);
    if (slot) slot.replaceChildren(preview.snapshot({ ...defaultCfg(), ...p.cfg, look: cfg.look }, 0.42));
    if (idx < allPresets.length) requestAnimationFrame(next);
  };
  requestAnimationFrame(next);
}

function switchTab(next) {
  tab = next;
  stopLoop();
  stopQueue();
  for (const b of drawer.querySelectorAll('#studio-tabs [data-st]')) {
    const on = b.dataset.st === tab;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  }
  for (const p of drawer.querySelectorAll('.studio-pane')) {
    p.hidden = p.id !== `studio-pane-${tab}`;
  }
  if (drawer.hidden) return;
  if (tab === 'design') {
    preview?.setCfg(cfg);
    startLoop();
  } else if (tab === 'gallery') {
    renderGallery();
  } else if (tab === 'presets') {
    renderPresets();
  }
}

function randomizeCfg() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const gender = pick(['male', 'female']);
  const outfit = pick(OUTFITS_BY_GENDER[gender]);
  const style = pick(HAIR_BY_GENDER[gender]);
  const accs = [null, null, ...ACCESSORIES];
  const femBottom = outfit === 'aodai' ? 'pants' : pick(BOTTOMS);
  const bottom = gender === 'male' ? pick(['pants', 'shorts']) : femBottom;
  const socks = bottom === 'pants' ? 'none' : pick(SOCKS);
  const shoe = gender === 'male' ? pick(['sneaker', 'loafer']) : pick(SHOES);
  const handbag = gender === 'female' ? pick(HANDBAGS) : 'none';
  const pattern = pick(['none', 'none', ...PATTERNS]);
  const shirt = pick(ALL_COLORS);
  const patternColor = hexLum(shirt) > 0.45 ? pick(['#1E1E22', '#2E5BBA', '#B5323A']) : pick(['#F4F1EA', '#F2C14E', '#A7D3F5']);
  pantsTouched = false;
  cfg = {
    ...cfg,
    gender,
    outfit,
    collar: pick(['#1E1E22', '#2B3A55', '#F4F1EA', '#B5323A']),
    bottom,
    socks,
    shoe,
    handbag,
    handbagColor: pick(['#1C1D22', '#5C3A28', '#D97757', '#E7DFD3']),
    pattern,
    patternColor,
    phone: pick(['#1C1F25', '#A7D3F5', '#F3C6D4', '#F4F1EA']),
    style,
    acc: pick(accs),
    skin: pick(SKIN_TONES),
    iris: pick(IRIS_COLORS),
    hair: pick(HAIRS),
    shirt,
    pants: outfit === 'aodai' ? '#F4F1EA' : pick(['#3A4150', '#2B2F36', '#33415C', '#4A4E59', '#F4F1EA']),
    shoes: pick(['#1B1D22', '#2D2A2E', '#5A3825', '#F4F1EA']),
    tie: pick(['#B5323A', '#2E5BBA', '#D9A65B', '#2A9D8F']),
    trim: pick(['#2B2F36', '#F4F1EA', '#5F8FD8', '#B5323A']),
    apron: pick(['#C9A27E', '#F4F1EA', '#33415C', '#3E8E7E']),
  };
  applyDesignChange();
}

export const setup = setupStudioView;
export function setupStudioView() {
  drawer = $('dr-studio');
  const btn = $('btn-studio');
  if (!drawer) return;
  cfg = defaultCfg();

  const setOpen = (open) => {
    drawer.hidden = !open;
    btn?.setAttribute('aria-pressed', String(open));
    stopLoop();
    stopQueue();
    if (!open) {
      preview?.dispose();
      preview = null;
      $('studio-canvas-slot')?.replaceChildren();
      return;
    }
    try {
      needWorld();
      preview = createPreview({ width: 360, height: 420 });
      const slot = $('studio-canvas-slot');
      slot?.replaceChildren(preview.canvas);
      renderControlMarkup();
      syncControls();
      switchTab(tab);
    } catch (err) {
      toast(err?.message || 'Không thể khởi tạo xem trước 3D');
    }
  };

  btn?.addEventListener('click', () => setOpen(drawer.hidden));
  drawer.querySelector('[data-close]')?.addEventListener('click', () => setOpen(false));
  drawer.querySelectorAll('#studio-tabs [data-st]').forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.st));
  });

  const slot = $('studio-canvas-slot');
  slot?.addEventListener('pointerdown', (e) => {
    if (!preview) return;
    dragging = true;
    dragX = e.clientX;
    preview.canvas.setPointerCapture?.(e.pointerId);
  });
  slot?.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    rotY += (e.clientX - dragX) * 0.014;
    dragX = e.clientX;
  });
  const endDrag = () => { dragging = false; };
  slot?.addEventListener('pointerup', endDrag);
  slot?.addEventListener('pointercancel', endDrag);

  $('studio-spin-tgl')?.addEventListener('click', () => {
    spinning = !spinning;
    const tgl = $('studio-spin-tgl');
    if (tgl) {
      tgl.setAttribute('aria-pressed', String(spinning));
      tgl.textContent = spinning ? 'Tạm dừng xoay' : 'Tự xoay';
    }
  });

  $('studio-pose')?.addEventListener('change', (e) => {
    anim = e.target.value || 'idle';
  });

  $('studio-random')?.addEventListener('click', randomizeCfg);

  $('studio-save')?.addEventListener('click', () => {
    const suggested = editingName || OUTFIT_LABELS[cfg.outfit] || 'Trang phục mới';
    const raw = prompt('Nhập tên cho mẫu trang phục:', suggested);
    if (raw === null) return;
    const name = raw.trim().slice(0, 40);
    if (!name) return;
    editingName = name;
    const next = wardrobe.savePreset(wardrobe.load(), { name, cfg, skill: selectedSkill });
    wardrobe.save(next);
    toast(`Đã lưu mẫu "${name}"`);
    if (tab === 'presets') renderPresets();
  });

  const controlsHost = $('studio-controls');
  controlsHost?.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.stGender) {
      const g = b.dataset.stGender;
      if (g === cfg.gender) return;
      const starter = GENDER_STARTERS[g];
      pantsTouched = false;
      if (starter) {
        cfg = {
          ...defaultCfg(),
          look: cfg.look,
          skin: cfg.skin,
          iris: cfg.iris,
          hair: cfg.hair,
          ...starter,
        };
      } else {
        cfg.gender = g;
      }
      applyDesignChange();
      return;
    }
    if (b.dataset.stLook) { cfg.look = b.dataset.stLook; applyDesignChange(); return; }
    if (b.dataset.stOutfit) {
      const nextOutfit = b.dataset.stOutfit;
      if (!pantsTouched) cfg.pants = nextOutfit === 'aodai' ? '#F4F1EA' : (nextOutfit === 'blouse' ? '#1B1B1F' : '#3A4150');
      cfg.outfit = nextOutfit;
      applyDesignChange();
      return;
    }
    if (b.dataset.stBottom) { cfg.bottom = b.dataset.stBottom; applyDesignChange(); return; }
    if (b.dataset.stSocks) { cfg.socks = b.dataset.stSocks; applyDesignChange(); return; }
    if (b.dataset.stShoe) { cfg.shoe = b.dataset.stShoe; applyDesignChange(); return; }
    if (b.dataset.stPattern) {
      const prev = cfg.pattern;
      cfg.pattern = b.dataset.stPattern;
      if (cfg.pattern !== 'none' && (!cfg.patternColor || (prev === 'none' && Math.abs(hexLum(cfg.patternColor) - hexLum(cfg.shirt)) < 0.12) || cfg.patternColor.toLowerCase() === (cfg.shirt || '').toLowerCase())) {
        cfg.patternColor = contrastColor(cfg.shirt);
      }
      applyDesignChange();
      return;
    }
    if (b.dataset.stHandbag) { cfg.handbag = b.dataset.stHandbag; applyDesignChange(); return; }
    if (b.dataset.stStyle) { cfg.style = b.dataset.stStyle; applyDesignChange(); return; }
    if ('stAcc' in b.dataset) { cfg.acc = b.dataset.stAcc || null; applyDesignChange(); return; }
    if (b.dataset.stHair) { cfg.hair = b.dataset.stHair; applyDesignChange(); return; }
    if (b.dataset.stSkin) { cfg.skin = b.dataset.stSkin; applyDesignChange(); return; }
    if (b.dataset.stIris) { cfg.iris = b.dataset.stIris; applyDesignChange(); }
  });

  controlsHost?.addEventListener('input', (e) => {
    const k = e.target?.dataset?.stColor;
    if (!k) return;
    if (k === 'pants') pantsTouched = true;
    cfg[k] = e.target.value;
    applyDesignChange();
  });

  controlsHost?.addEventListener('change', (e) => {
    if (!e.target?.matches?.('[data-st-skill]')) return;
    selectedSkill = skillById(e.target.value)?.id || null;
  });

  $('studio-gallery')?.addEventListener('click', (e) => {
    const presetCard = e.target.closest('[data-st-pick-preset]');
    if (presetCard) {
      if (presetCard.dataset.stPickPreset === 'secretary') {
        const secBuiltin = wardrobe.BUILTIN_LOOKS.find((x) => x.id === 'builtin:secretary');
        editingName = 'Thư ký (bản sao)';
        selectedSkill = skillById(secBuiltin?.skill)?.id || null;
        pantsTouched = true;
        cfg = { ...defaultCfg(), look: cfg.look, ...wardrobe.cleanCfg(wardrobe.SECRETARY_LOOK) };
        switchTab('design');
        syncControls();
      }
      return;
    }
    const card = e.target.closest('[data-st-pick-outfit]');
    if (!card) return;
    const nextOutfit = card.dataset.stPickOutfit;
    const pickGender = card.dataset.stPickGender || cfg.gender || 'male';
    pantsTouched = false;
    cfg = { ...defaultCfg(), ...galleryItemCfg(pickGender, nextOutfit) };
    switchTab('design');
    syncControls();
  });

  $('studio-presets')?.addEventListener('click', (e) => {
    const act = e.target.closest('[data-st-act]');
    if (!act) return;
    const { stAct: action, id, proj } = act.dataset;
    const store = wardrobe.load();

    if (action === 'edit') {
      const p = [...wardrobe.BUILTIN_LOOKS, ...store.presets].find((x) => x.id === id);
      if (!p) return;
      editingName = p.builtin ? `${p.name} (bản sao)` : p.name;
      selectedSkill = skillById(p.skill)?.id || null;
      pantsTouched = Boolean(p.cfg?.pants);
      cfg = { ...defaultCfg(), look: cfg.look, ...wardrobe.cleanCfg(p.cfg) };
      switchTab('design');
      syncControls();
      return;
    }
    if (action === 'del') {
      const p = store.presets.find((x) => x.id === id);
      if (!p || !confirm(`Xóa mẫu "${p.name}"?`)) return;
      wardrobe.save(wardrobe.deletePreset(store, id));
      toast(`Đã xóa "${p.name}"`);
      renderPresets();
      return;
    }
    if (action === 'me') {
      const nextId = store.me === id ? null : id;
      wardrobe.save(wardrobe.setMe(store, nextId));
      toast(nextId ? 'Đã đặt làm nhân vật của bạn' : 'Đã trở về nhân vật mặc định');
      renderPresets();
      return;
    }
    if (action === 'assign') {
      const card = act.closest('[data-preset-card]');
      const sel = card?.querySelector('select[data-st-proj]');
      const targetProj = sel?.value;
      if (!targetProj) return;
      wardrobe.save(wardrobe.assign(store, targetProj, id));
      toast(`Đã gán mẫu cho dự án "${targetProj}"`);
      renderPresets();
      return;
    }
    if (action === 'unassign' && proj) {
      wardrobe.save(wardrobe.assign(store, proj, null));
      toast(`Đã bỏ gán dự án "${proj}"`);
      renderPresets();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopLoop();
    else startLoop();
  });

  window.addEventListener('office:wardrobe', () => {
    if (drawer && !drawer.hidden && tab === 'presets') renderPresets();
  });
}
