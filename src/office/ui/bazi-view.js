// Controller for the Secretary's BaZi ("Coi bát tự") quick reading modal, camera fly-to, and local persistence.
import * as THREE from 'three';
import { state } from '../core/state.js';
import { $, small } from '../core/env.js';
import { camera, controls } from '../scene/renderer.js';
import { focusTarget } from '../core/loop.js';
import { setView } from './camera-bar.js';
import { exitFp, fp } from '../interact/first-person.js';
import { drS } from './session-drawer.js';
import { queueUi } from './activity.js';
import { closePlace, plcState } from '../interact/place-cards.js';
import { beginBaziReading, endBaziReading, secretary } from '../people/secretary.js';
import { computeBazi, findCurrentDaiVan } from '../../shared/bazi/pillars.js';
import { MAX_YEAR, MIN_YEAR } from '../../shared/bazi/calendar.js';
import { CUSTOM_PLACE_ID, PLACES } from '../../shared/bazi/places.js';
import { quickReading } from '../../shared/bazi/reading.js';

const STORAGE_KEY = 'office-bazi-last';
const PILLAR_ORDER = [
  ['hour', 'GIỜ'],
  ['day', 'NGÀY'],
  ['month', 'THÁNG'],
  ['year', 'NĂM'],
];
const ELEMENT_LIST = ['Mộc', 'Hỏa', 'Thổ', 'Kim', 'Thủy'];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = (n) => String(n).padStart(2, '0');

let modal, card, form, rightPane, errEl;
let gender = 'male';
let calendar = 'solar';
let savedCam = null;
let lastFocus = null;
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _horizFwd = new THREE.Vector3();

function nowVietnamParts() {
  const vn = new Date(Date.now() + 7 * 3600000);
  return {
    year: Math.min(MAX_YEAR, Math.max(MIN_YEAR, vn.getUTCFullYear())),
    month: vn.getUTCMonth() + 1,
    day: vn.getUTCDate(),
    hour: vn.getUTCHours(),
    minute: vn.getUTCMinutes(),
  };
}

function loadSavedInput() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && typeof p === 'object' ? p : null;
  } catch {
    return null;
  }
}

function saveLastInput(payload) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* storage blocked */
  }
}

function baguaSvgMarkup() {
  // Purely geometric decorative Bagua octagon + yin-yang ring behind the initial current-moment cards
  let lines = '';
  for (let i = 0; i < 8; i++) {
    const angle = i * 45;
    const bits = [(i >> 2) & 1, (i >> 1) & 1, i & 1];
    lines += `<g transform="rotate(${angle} 120 120)">`;
    bits.forEach((b, k) => {
      const y = 26 + k * 7;
      if (b === 1) {
        lines += `<line x1="106" y1="${y}" x2="134" y2="${y}" stroke="rgba(217,178,95,0.45)" stroke-width="2.4" stroke-linecap="round"/>`;
      } else {
        lines += `<line x1="106" y1="${y}" x2="117" y2="${y}" stroke="rgba(217,178,95,0.45)" stroke-width="2.4" stroke-linecap="round"/>`;
        lines += `<line x1="123" y1="${y}" x2="134" y2="${y}" stroke="rgba(217,178,95,0.45)" stroke-width="2.4" stroke-linecap="round"/>`;
      }
    });
    lines += '</g>';
  }
  return `
    <svg class="bazi-bagua-svg" viewBox="0 0 240 240" aria-hidden="true">
      <circle cx="120" cy="120" r="110" fill="none" stroke="rgba(217,178,95,0.22)" stroke-width="1.2" stroke-dasharray="3 5"/>
      <circle cx="120" cy="120" r="88" fill="none" stroke="rgba(217,178,95,0.28)" stroke-width="1.4"/>
      <circle cx="120" cy="120" r="62" fill="none" stroke="rgba(217,178,95,0.2)" stroke-width="1"/>
      ${lines}
      <circle cx="120" cy="120" r="34" fill="rgba(16,22,42,0.75)" stroke="rgba(217,178,95,0.42)" stroke-width="1.4"/>
      <path d="M120,86 A34,34 0 0,1 120,154 A17,17 0 0,1 120,120 A17,17 0 0,0 120,86 Z" fill="rgba(217,178,95,0.22)"/>
      <circle cx="120" cy="103" r="4.2" fill="rgba(217,178,95,0.45)"/>
      <circle cx="120" cy="137" r="4.2" fill="rgba(10,14,27,0.85)" stroke="rgba(217,178,95,0.45)" stroke-width="1"/>
    </svg>
  `;
}

function renderPillarCard(posLabel, p, detailed) {
  if (!p) {
    return `
      <div class="bazi-pillar">
        <span class="bazi-pillar-pos">${esc(posLabel)}</span>
        <span class="bazi-god"></span>
        <span class="bazi-unknown-q">?</span>
        <span class="bazi-unknown-note">Không rõ giờ sinh</span>
      </div>
    `;
  }
  const godHtml = detailed
    ? p.thapThan === 'Nhật chủ'
      ? '<span class="bazi-god bazi-god--dm">Nhật chủ</span>'
      : `<span class="bazi-god">${esc(p.thapThan)}</span>`
    : '';
  const hiddenHtml = detailed
    ? `<div class="bazi-hidden">${p.hiddenStems
        .map(
          (hs) =>
            `<div class="bazi-hidden-row"><span data-el="${esc(hs.element)}">${esc(hs.stem)}</span><span>${esc(hs.thapThan)}</span></div>`,
        )
        .join('')}</div>`
    : '';
  return `
    <div class="bazi-pillar">
      <span class="bazi-pillar-pos">${esc(posLabel)}</span>
      ${godHtml}
      <span class="bazi-glyph" data-el="${esc(p.stemElement)}">${esc(p.stem)}</span>
      <span class="bazi-glyph bazi-glyph--branch" data-el="${esc(p.branchElement)}">${esc(p.branch)}</span>
      <span class="bazi-napam">${esc(p.napAm)}</span>
      ${hiddenHtml}
    </div>
  `;
}

function renderCurrentMoment() {
  const vn = nowVietnamParts();
  const res = computeBazi({
    calendar: 'solar',
    day: vn.day,
    month: vn.month,
    year: vn.year,
    hour: vn.hour,
    minute: vn.minute,
    timeKnown: true,
    gender: 'male',
    place: 'Hà Nội',
  });
  const cards = PILLAR_ORDER.map(([key, label]) => renderPillarCard(label, res.pillars[key], false)).join('');
  rightPane.innerHTML = `
    <div class="bazi-bagua-wrap">
      ${baguaSvgMarkup()}
      <p class="bazi-caption">
        Tứ trụ của thời điểm hiện tại
        <span class="bazi-subcaption">Giờ Việt Nam: ${esc(pad2(vn.day))}/${esc(pad2(vn.month))}/${esc(vn.year)} · ${esc(pad2(vn.hour))}:${esc(pad2(vn.minute))}</span>
      </p>
      <div class="bazi-pillars">${cards}</div>
    </div>
  `;
}

function renderResult(res) {
  const s = res.solarDate;
  const l = res.lunarDate;
  const clockStr = res.clockTime ? `${pad2(res.clockTime.hour)}:${pad2(res.clockTime.minute)}` : 'Không rõ giờ';
  const lst = res.localSolarTime;
  const lstStr = res.timeKnown ? `${pad2(lst.hour)}:${pad2(lst.minute)}` : '12:00 (quy ước không rõ giờ)';

  const cards = PILLAR_ORDER.map(([key, label]) => renderPillarCard(label, res.pillars[key], true)).join('');

  const bars = ELEMENT_LIST.map((el) => {
    const pct = res.elements[el] ?? 0;
    return `
      <div class="bazi-bar-row">
        <span data-el="${esc(el)}">${esc(el)}</span>
        <span class="bazi-bar-track"><i class="bazi-bar-fill" data-el="${esc(el)}" style="width:${esc(Math.min(100, pct))}%"></i></span>
        <span class="bazi-bar-pct">${esc(pct)}%</span>
      </div>
    `;
  }).join('');

  const missingText = res.missingElements.length ? `Khuyết: ${res.missingElements.join(', ')}` : 'Đủ ngũ hành';

  const curDv = findCurrentDaiVan(res);
  const dvCards = res.daiVan.pillars
    .map((dv) => {
      const cur = curDv === dv;
      const ageLabel = dv.startMonths ? `${dv.startAge}t${dv.startMonths}` : `${dv.startAge} tuổi`;
      const startLabel = `${pad2(dv.startDate.month)}/${dv.startDate.year}`;
      const rangeTitle = `${pad2(dv.startDate.day)}/${startLabel} – ${pad2(dv.endDate.day)}/${pad2(dv.endDate.month)}/${dv.endDate.year}`;
      return `
        <div class="bazi-dv-card${cur ? ' is-current' : ''}" title="${esc(rangeTitle)}">
          <span class="bazi-dv-age">${esc(ageLabel)}</span>
          <span class="bazi-dv-year">${esc(startLabel)}</span>
          <span class="bazi-dv-name"><span data-el="${esc(dv.stemElement)}">${esc(dv.stem)}</span> <span data-el="${esc(dv.branchElement)}">${esc(dv.branch)}</span></span>
        </div>
      `;
    })
    .join('');

  const nearTermHtml = res.nearTerm
    ? '<p class="bazi-warn">Lưu ý: Thời điểm sinh nằm trong vòng 30 phút quanh tiết khí giao tháng; trụ tháng (hoặc năm) có thể xê dịch theo phép tính thiên văn.</p>'
    : '';

  rightPane.innerHTML = `
    <div class="bazi-meta">
      <span>Dương lịch: ${esc(pad2(s.day))}/${esc(pad2(s.month))}/${esc(s.year)} · ${esc(clockStr)}</span>
      <span>Âm lịch: ${esc(pad2(l.day))}/${esc(pad2(l.month))}/${esc(l.year)}${l.leap ? ' (nhuận)' : ''}</span>
      <span>Giờ địa phương (trung bình): ${esc(lstStr)} · ${esc(res.place.name)}</span>
    </div>
    ${nearTermHtml}
    <div class="bazi-pillars">${cards}</div>
    <div class="bazi-section-row">
      <div class="bazi-bars">${bars}</div>
      <div class="bazi-badges">
        <span class="bazi-strength-badge">${esc(res.strength.label)} (${esc(res.strength.supportPct)}%)</span>
        <span class="bazi-missing-badge">${esc(missingText)}</span>
      </div>
    </div>
    <div>
      <h3 class="bazi-subhead">Đại vận (${esc(res.daiVan.direction)} · khởi ${esc(res.daiVan.startAgeYears)} tuổi ${esc(res.daiVan.startAgeMonths)} tháng)</h3>
      <div class="bazi-daivan">${dvCards}</div>
    </div>
    <div class="bazi-reading" id="bazi-reading"></div>
  `;

  const readBox = $('bazi-reading');
  const paragraphs = quickReading(res).split(/\n\n+/);
  for (const para of paragraphs) {
    const p = document.createElement('p');
    p.textContent = para;
    readBox.append(p);
  }
  rightPane.scrollTop = 0;
  if (window.innerWidth < 1100 && card) {
    const targetEl = rightPane.querySelector('.bazi-pillars') || rightPane;
    if (card.scrollHeight > card.clientHeight) {
      const cRect = card.getBoundingClientRect();
      const eRect = targetEl.getBoundingClientRect();
      const headH = card.querySelector('.bazi-head')?.getBoundingClientRect().height || 0;
      const delta = eRect.top - cRect.top - headH - 10;
      if (delta > 0) card.scrollTop += delta;
    }
  }
}

function setGender(next) {
  gender = next === 'female' ? 'female' : 'male';
  for (const b of form.querySelectorAll('[data-bazi-gender]')) {
    b.setAttribute('aria-pressed', String(b.dataset.baziGender === gender));
  }
}

function setCalendar(next) {
  calendar = next === 'lunar' ? 'lunar' : 'solar';
  for (const b of form.querySelectorAll('[data-bazi-cal]')) {
    b.setAttribute('aria-pressed', String(b.dataset.baziCal === calendar));
  }
  const leapWrap = $('bazi-leap-wrap');
  leapWrap.hidden = calendar !== 'lunar';
  if (calendar !== 'lunar') $('bazi-leap').checked = false;
}

function syncPlaceExtras() {
  const isCustom = $('bazi-place').value === CUSTOM_PLACE_ID;
  $('bazi-custom-place').hidden = !isCustom;
}

function syncTimeKnown() {
  const unknown = $('bazi-time-unknown').checked;
  $('bazi-hour').disabled = unknown;
  $('bazi-minute').disabled = unknown;
}

function applyPrefill() {
  const saved = loadSavedInput();
  const v = saved || {
    calendar: 'solar',
    gender: 'male',
    day: '',
    month: '',
    year: '',
    hour: '',
    minute: '',
    timeKnown: true,
    leap: false,
    placeId: 'ha-noi',
    longitude: 105.0,
    utcOffset: 7,
  };
  setGender(v.gender);
  setCalendar(v.calendar);
  $('bazi-leap').checked = Boolean(v.leap && calendar === 'lunar');
  $('bazi-day').value = v.day ?? '';
  $('bazi-month').value = v.month ?? '';
  $('bazi-year').value = v.year ?? '';
  $('bazi-hour').value = v.hour ?? '';
  $('bazi-minute').value = v.minute ?? '';
  $('bazi-time-unknown').checked = v.timeKnown === false;
  syncTimeKnown();
  const placeSel = $('bazi-place');
  if ([...placeSel.options].some((o) => o.value === v.placeId)) placeSel.value = v.placeId;
  else placeSel.value = 'ha-noi';
  $('bazi-lon').value = v.longitude ?? 105.0;
  $('bazi-utc').value = v.utcOffset ?? 7;
  syncPlaceExtras();
}

function showError(msg) {
  errEl.textContent = msg;
  errEl.hidden = !msg;
}

function readAndValidate() {
  const dayRaw = $('bazi-day').value.trim();
  const monthRaw = $('bazi-month').value.trim();
  const yearRaw = $('bazi-year').value.trim();
  if (!dayRaw || !monthRaw || !yearRaw) throw new RangeError('Vui lòng nhập đầy đủ ngày, tháng, năm sinh.');

  const day = Number(dayRaw);
  const month = Number(monthRaw);
  const year = Number(yearRaw);
  const leap = calendar === 'lunar' && $('bazi-leap').checked;
  const timeKnown = !$('bazi-time-unknown').checked;

  let hour = 12;
  let minute = 0;
  if (timeKnown) {
    const hRaw = $('bazi-hour').value.trim();
    const mRaw = $('bazi-minute').value.trim();
    if (!hRaw) throw new RangeError('Vui lòng nhập giờ sinh hoặc chọn "Không rõ giờ".');
    hour = Number(hRaw);
    minute = mRaw === '' ? 0 : Number(mRaw);
  }

  const placeId = $('bazi-place').value;
  let place = placeId;
  let longitude;
  let utcOffset;
  if (placeId === CUSTOM_PLACE_ID) {
    const lonRaw = $('bazi-lon').value.trim();
    const utcRaw = $('bazi-utc').value.trim();
    if (!lonRaw || !utcRaw) throw new RangeError('Vui lòng nhập đầy đủ kinh độ và múi giờ UTC.');
    longitude = Number(lonRaw);
    utcOffset = Number(utcRaw);
    place = { id: CUSTOM_PLACE_ID, name: `Ngoài VN (${longitude}°, UTC${utcOffset >= 0 ? `+${utcOffset}` : utcOffset})`, longitude, utcOffset };
  }

  const res = computeBazi({ calendar, day, month, year, leap, hour, minute, timeKnown, gender, place });
  return {
    res,
    saved: {
      calendar,
      gender,
      day,
      month,
      year,
      leap,
      hour: timeKnown ? hour : '',
      minute: timeKnown ? minute : '',
      timeKnown,
      placeId,
      longitude: longitude ?? res.place.longitude,
      utcOffset: utcOffset ?? res.place.utcOffset,
    },
  };
}

function focusCameraOnSecretary() {
  if (!secretary || !focusTarget || !camera || !controls) return;
  setView(null);

  const stageEl = $('stage');
  const stageRect = stageEl?.getBoundingClientRect();
  const cardRect = card?.getBoundingClientRect();
  if (!stageRect || !cardRect || stageRect.width < 1 || stageRect.height < 1) {
    state.zoomGoal = controls.maxZoom;
    focusTarget.set(secretary.pos.x, 0.72, secretary.pos.y);
    return;
  }

  const isNarrow = window.innerWidth < 1100;
  const isPhone = window.innerWidth <= 720;
  const visLeft = stageRect.left;
  const visRight = isNarrow ? stageRect.right : Math.min(stageRect.right, cardRect.left);
  const chipsEl = isPhone ? document.querySelector('.chips') : null;
  const chipsRect = chipsEl && getComputedStyle(chipsEl).display !== 'none' ? chipsEl.getBoundingClientRect() : null;
  const chipsBottom = chipsRect && chipsRect.height > 0 ? chipsRect.bottom : stageRect.top + 38;
  const visTop = isPhone ? Math.max(stageRect.top, chipsBottom) + 4 : stageRect.top + 4;
  const visBottom = isNarrow ? Math.min(stageRect.bottom, cardRect.top) : stageRect.bottom;
  const availW = Math.max(0, visRight - visLeft);
  const availH = Math.max(0, visBottom - visTop);

  camera.updateMatrixWorld();
  _camFwd.subVectors(controls.target, camera.position).normalize();
  _camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  _horizFwd.set(_camFwd.x, 0, _camFwd.z).normalize();

  // Compute exact orthographic frustum from live stageRect so resize events stay accurate before ResizeObserver
  const aspect = stageRect.width / stageRect.height;
  const s = Math.max(8.8, 12 / aspect);
  const frustumW = 2 * s * aspect;
  const frustumH = 2 * s;
  const cosPitch = Math.max(0.35, Math.abs(_camUp.y));

  const charWorldH = isPhone ? 1.85 : 1.5;
  const projCharH = charWorldH * cosPitch;
  const fallbackAvailH = availH > 40 ? availH : stageRect.height * 0.45;
  const desiredPx = isPhone
    ? Math.max(74, availH - 60 - 8)
    : Math.min(window.innerHeight * 0.28, Math.max(40, fallbackAvailH * 0.46));
  const zoomForPx = (desiredPx / stageRect.height) * (frustumH / projCharH);

  // On phone/narrow screens, never zoom OUT smaller than before click; reserve ~60px for name tag
  let goalZoom;
  if (isPhone && availH > 40) {
    goalZoom = Math.min(controls.maxZoom, Math.max(camera.zoom, controls.minZoom, zoomForPx));
  } else if (isNarrow && availH > 40) {
    const bubblePadPx = 74;
    const maxPxPerMeter = Math.max(16, (availH - bubblePadPx - 14) / 2.15);
    const maxFitZoom = (maxPxPerMeter * frustumH) / (stageRect.height * cosPitch);
    goalZoom = Math.min(controls.maxZoom, Math.max(camera.zoom, Math.min(maxFitZoom, Math.max(camera.zoom * 1.4, zoomForPx))));
    goalZoom = Math.max(controls.minZoom, goalZoom);
  } else {
    goalZoom = Math.min(controls.maxZoom, Math.max(camera.zoom * 1.6, zoomForPx));
  }
  state.zoomGoal = goalZoom;

  const anchorY = isPhone ? 0.92 : 0.72;
  const pxPerMeter = (stageRect.height * goalZoom * cosPitch) / frustumH;
  const footPx = (isPhone ? 0.92 : 0.76) * pxPerMeter;
  const headCrownPx = (isPhone ? 1.0 : 0.8) * pxPerMeter;
  const topNeedPx = isPhone ? headCrownPx + 60 : 1.42 * pxPerMeter + 66;

  let targetX = stageRect.left + stageRect.width * 0.5;
  let targetY = stageRect.top + stageRect.height * 0.55;
  if (!isNarrow && availW >= 110) {
    targetX = visLeft + availW * 0.5;
    targetY = visTop + Math.max(topNeedPx + 12, Math.min(availH - footPx - 16, availH * 0.56));
  } else if (availH >= 60) {
    targetX = visLeft + Math.max(availW, stageRect.width) * 0.5;
    const minY = visTop + (isPhone || availH >= footPx + topNeedPx + 18 ? topNeedPx : headCrownPx + 10);
    const maxY = visBottom - footPx - 8;
    targetY = minY <= maxY ? (minY + maxY) * 0.5 : Math.max(visTop + headCrownPx, maxY);
  } else {
    targetX = stageRect.left + stageRect.width * (small.matches ? 0.5 : 0.18);
    targetY = Math.max(stageRect.top + 80, stageRect.bottom - 52);
  }

  const ndcX = Math.max(-0.9, Math.min(0.9, ((targetX - stageRect.left) / stageRect.width) * 2 - 1));
  const ndcY = Math.max(-0.9, Math.min(0.9, -(((targetY - stageRect.top) / stageRect.height) * 2 - 1)));

  const halfW = frustumW / (2 * goalZoom);
  const halfH = frustumH / (2 * goalZoom);
  const dx = -ndcX * halfW;
  const dy = -ndcY * (halfH / Math.max(0.35, Math.abs(_camFwd.y)));

  focusTarget.set(secretary.pos.x, anchorY, secretary.pos.y).addScaledVector(_camRight, dx).addScaledVector(_horizFwd, dy);
}

function getFocusableElements() {
  return [...card.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter(
    (n) => !n.disabled && n.offsetParent !== null && !n.closest('[hidden]'),
  );
}

export function openBazi() {
  if (!modal || !modal.hidden) return;
  if (fp.on) exitFp();
  if (plcState.id) closePlace();
  if (state.selectedId) {
    drS.hidden = true;
    state.selectedId = null;
    state.subView = null;
    queueUi();
  }

  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (focusTarget && camera) savedCam = { target: focusTarget.clone(), zoom: state.zoomGoal ?? camera.zoom };

  showError('');
  applyPrefill();
  renderCurrentMoment();
  modal.hidden = false;

  beginBaziReading(camera?.position);
  secretary?.bubbleEl?.classList.add('bazi-hide-phone');
  focusCameraOnSecretary();

  requestAnimationFrame(() => {
    if (!modal.hidden) focusCameraOnSecretary();
    const closeBtn = $('bazi-close');
    closeBtn?.focus({ preventScroll: true });
  });
}

export function closeBazi() {
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  endBaziReading();
  secretary?.bubbleEl?.classList.remove('bazi-hide-phone');
  if (savedCam && focusTarget) {
    focusTarget.copy(savedCam.target);
    state.zoomGoal = savedCam.zoom;
    state.lastUserCam = performance.now();
  }
  savedCam = null;
  if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
}

export function setup() {
  modal = $('bazi-modal');
  card = $('bazi-card');
  form = $('bazi-form');
  rightPane = $('bazi-right');
  errEl = $('bazi-error');
  if (!modal || !card || !form || !rightPane || !errEl) return;

  const placeSel = $('bazi-place');
  placeSel.replaceChildren(
    ...PLACES.map((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.custom ? p.name : `${p.name} (${p.longitude.toFixed(1)}°E)`;
      return opt;
    }),
  );

  applyPrefill();
  renderCurrentMoment();

  form.addEventListener('click', (e) => {
    const g = e.target.closest('[data-bazi-gender]');
    if (g) { setGender(g.dataset.baziGender); return; }
    const c = e.target.closest('[data-bazi-cal]');
    if (c) setCalendar(c.dataset.baziCal);
  });

  $('bazi-time-unknown').addEventListener('change', syncTimeKnown);
  placeSel.addEventListener('change', syncPlaceExtras);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      const { res, saved } = readAndValidate();
      showError('');
      saveLastInput(saved);
      renderResult(res);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Thông tin ngày giờ chưa hợp lệ.');
      renderCurrentMoment();
    }
  });

  const syncOnLayout = () => {
    if (modal.hidden) return;
    focusCameraOnSecretary();
    requestAnimationFrame(() => {
      if (!modal.hidden) focusCameraOnSecretary();
    });
  };
  addEventListener('resize', syncOnLayout);
  const stageEl = $('stage');
  if (stageEl && typeof ResizeObserver === 'function') {
    new ResizeObserver(syncOnLayout).observe(stageEl);
  }

  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.closest('[data-close]')) closeBazi();
  });

  card.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const focusables = getFocusableElements();
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) {
      e.preventDefault();
      e.stopPropagation();
      closeBazi();
    }
  }, true);
}
