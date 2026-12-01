// Core BaZi (Four Pillars) calculation engine: pure JS, zero DOM, deterministic.
import {
  JIE_TERMS,
  MIN_YEAR,
  MAX_YEAR,
  assertValidSolarDate,
  jdn,
  lunarToSolar,
  solarTermTime,
  solarToLunar,
} from './calendar.js';
import { resolvePlace } from './places.js';

export const ELEMENTS = ['Mộc', 'Hỏa', 'Thổ', 'Kim', 'Thủy'];

export const STEMS = [
  { index: 0, name: 'Giáp', element: 'Mộc', yinYang: 'Dương' },
  { index: 1, name: 'Ất', element: 'Mộc', yinYang: 'Âm' },
  { index: 2, name: 'Bính', element: 'Hỏa', yinYang: 'Dương' },
  { index: 3, name: 'Đinh', element: 'Hỏa', yinYang: 'Âm' },
  { index: 4, name: 'Mậu', element: 'Thổ', yinYang: 'Dương' },
  { index: 5, name: 'Kỷ', element: 'Thổ', yinYang: 'Âm' },
  { index: 6, name: 'Canh', element: 'Kim', yinYang: 'Dương' },
  { index: 7, name: 'Tân', element: 'Kim', yinYang: 'Âm' },
  { index: 8, name: 'Nhâm', element: 'Thủy', yinYang: 'Dương' },
  { index: 9, name: 'Quý', element: 'Thủy', yinYang: 'Âm' },
];

export const BRANCHES = [
  { index: 0, name: 'Tý', element: 'Thủy', yinYang: 'Dương', hidden: [9] },
  { index: 1, name: 'Sửu', element: 'Thổ', yinYang: 'Âm', hidden: [5, 9, 7] },
  { index: 2, name: 'Dần', element: 'Mộc', yinYang: 'Dương', hidden: [0, 2, 4] },
  { index: 3, name: 'Mão', element: 'Mộc', yinYang: 'Âm', hidden: [1] },
  { index: 4, name: 'Thìn', element: 'Thổ', yinYang: 'Dương', hidden: [4, 1, 9] },
  { index: 5, name: 'Tỵ', element: 'Hỏa', yinYang: 'Âm', hidden: [2, 6, 4] },
  { index: 6, name: 'Ngọ', element: 'Hỏa', yinYang: 'Dương', hidden: [3, 5] },
  { index: 7, name: 'Mùi', element: 'Thổ', yinYang: 'Âm', hidden: [5, 3, 1] },
  { index: 8, name: 'Thân', element: 'Kim', yinYang: 'Dương', hidden: [6, 8, 4] },
  { index: 9, name: 'Dậu', element: 'Kim', yinYang: 'Âm', hidden: [7] },
  { index: 10, name: 'Tuất', element: 'Thổ', yinYang: 'Dương', hidden: [4, 7, 3] },
  { index: 11, name: 'Hợi', element: 'Thủy', yinYang: 'Âm', hidden: [8, 0] },
];

// Standard 60-pair (30 entries) Nap Am table indexed by Math.floor(sexagenaryIndex / 2), 0 = Giap Ty.
export const NAP_AM_TABLE = [
  'Hải Trung Kim',
  'Lô Trung Hỏa',
  'Đại Lâm Mộc',
  'Lộ Bàng Thổ',
  'Kiếm Phong Kim',
  'Sơn Đầu Hỏa',
  'Giản Hạ Thủy',
  'Thành Đầu Thổ',
  'Bạch Lạp Kim',
  'Dương Liễu Mộc',
  'Tuyền Trung Thủy',
  'Ốc Thượng Thổ',
  'Tích Lịch Hỏa',
  'Tùng Bách Mộc',
  'Trường Lưu Thủy',
  'Sa Trung Kim',
  'Sơn Hạ Hỏa',
  'Bình Địa Mộc',
  'Bích Thượng Thổ',
  'Kim Bạch Kim',
  'Phúc Đăng Hỏa',
  'Thiên Hà Thủy',
  'Đại Trạch Thổ',
  'Thoa Xuyến Kim',
  'Tang Đố Mộc',
  'Đại Khê Thủy',
  'Sa Trung Thổ',
  'Thiên Thượng Hỏa',
  'Thạch Lựu Mộc',
  'Đại Hải Thủy',
];

const HIDDEN_WEIGHTS = {
  1: [1.0],
  2: [0.7, 0.3],
  3: [0.6, 0.3, 0.1],
};

const mod = (n, m) => ((n % m) + m) % m;
const elemIdxOf = (name) => ELEMENTS.indexOf(name);

/** Sexagenary index 0..59 (0 = Giap Ty) for matching parity (stemIndex, branchIndex). */
export function sexagenaryIndex(stemIndex, branchIndex) {
  return mod(6 * stemIndex - 5 * branchIndex, 60);
}

/** Nap Am name for `(stemIndex, branchIndex)`. */
export function napAmOf(stemIndex, branchIndex) {
  return NAP_AM_TABLE[Math.floor(sexagenaryIndex(stemIndex, branchIndex) / 2)];
}

/** Ten Gods ("Thập thần") of `stemIndex` relative to the Day Master (`dmStemIndex`). */
export function thapThanOf(dmStemIndex, stemIndex) {
  const dmElem = Math.floor(dmStemIndex / 2);
  const stElem = Math.floor(stemIndex / 2);
  const samePol = dmStemIndex % 2 === stemIndex % 2;
  const diff = mod(stElem - dmElem, 5);
  if (diff === 0) return samePol ? 'Tỷ Kiên' : 'Kiếp Tài';
  if (diff === 1) return samePol ? 'Thực Thần' : 'Thương Quan';
  if (diff === 2) return samePol ? 'Thiên Tài' : 'Chính Tài';
  if (diff === 3) return samePol ? 'Thất Sát' : 'Chính Quan';
  return samePol ? 'Thiên Ấn' : 'Chính Ấn';
}

function makePillar(stemIndex, branchIndex, dmStemIndex, { isDayMaster = false } = {}) {
  const stem = STEMS[stemIndex];
  const branch = BRANCHES[branchIndex];
  const weights = HIDDEN_WEIGHTS[branch.hidden.length];
  return {
    name: `${stem.name} ${branch.name}`,
    stemIndex,
    branchIndex,
    stem: stem.name,
    branch: branch.name,
    element: stem.element,
    stemElement: stem.element,
    branchElement: branch.element,
    yinYang: stem.yinYang,
    branchYinYang: branch.yinYang,
    napAm: napAmOf(stemIndex, branchIndex),
    thapThan: isDayMaster ? 'Nhật chủ' : thapThanOf(dmStemIndex, stemIndex),
    hiddenStems: branch.hidden.map((hsIdx, i) => {
      const hs = STEMS[hsIdx];
      return {
        stemIndex: hsIdx,
        stem: hs.name,
        element: hs.element,
        yinYang: hs.yinYang,
        weight: weights[i],
        thapThan: thapThanOf(dmStemIndex, hsIdx),
      };
    }),
  };
}

function computeElementsAndStrength(pillars, dmStemIndex) {
  const raw = { Mộc: 0, Hỏa: 0, Thổ: 0, Kim: 0, Thủy: 0 };
  const active = [pillars.hour, pillars.day, pillars.month, pillars.year].filter(Boolean);
  let totalRaw = 0;

  for (const p of active) {
    raw[p.stemElement] += 1;
    totalRaw += 1;
    for (const hs of p.hiddenStems) {
      raw[hs.element] += hs.weight;
      totalRaw += hs.weight;
    }
  }

  const missingElements = ELEMENTS.filter((e) => raw[e] === 0);
  const percentages = {};
  let pctSum = 0;
  let maxKey = null;
  for (const e of ELEMENTS) {
    if (raw[e] === 0) {
      percentages[e] = 0;
      continue;
    }
    const v = Math.round((raw[e] / totalRaw) * 1000) / 10;
    percentages[e] = v;
    pctSum += v;
    if (!maxKey || raw[e] > raw[maxKey]) maxKey = e;
  }
  if (maxKey) {
    const residual = Math.round((100 - pctSum) * 10) / 10;
    percentages[maxKey] = Math.round((percentages[maxKey] + residual) * 10) / 10;
  }

  const dmElemIdx = elemIdxOf(STEMS[dmStemIndex].element);
  const dmElem = ELEMENTS[dmElemIdx];
  const prodElem = ELEMENTS[mod(dmElemIdx - 1, 5)];
  // Month branch carries 2x weight for quick strength assessment.
  let supportRaw = raw[dmElem] + raw[prodElem];
  for (const hs of pillars.month.hiddenStems) {
    if (hs.element === dmElem || hs.element === prodElem) supportRaw += hs.weight;
  }
  const supportPct = Math.round((supportRaw / (totalRaw + 1)) * 1000) / 10;
  const label = supportPct >= 55 ? 'Thân vượng' : supportPct <= 40 ? 'Thân nhược' : 'Trung hòa';

  return {
    elements: percentages,
    missingElements,
    strength: {
      label,
      supportPct,
      dmElement: dmElem,
      resourceElement: prodElem,
    },
  };
}

function addMonthsToDate({ year, month, day }, months) {
  const total = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  return { year: targetYear, month: targetMonth, day: Math.min(day, maxDay) };
}

const dateKey = (d) => d.year * 10000 + d.month * 100 + d.day;

/** Return the active Dai Van pillar for `now` (Vietnam UTC+7 date compared against exact startDate), or null. */
export function findCurrentDaiVan(result, now = new Date()) {
  const list = result?.daiVan?.pillars;
  if (!list?.length) return null;
  const vn = new Date(now.getTime() + 7 * 3600000);
  const todayKey = dateKey({
    year: vn.getUTCFullYear(),
    month: vn.getUTCMonth() + 1,
    day: vn.getUTCDate(),
  });
  return list.find((dv) => todayKey >= dateKey(dv.startDate) && todayKey < dateKey(dv.endDate)) || null;
}

/**
 * Compute BaZi (Four Pillars) reading data for solar or lunar input.
 * Note: Historical time-zone changes (e.g. UTC+8 in South Vietnam during 1960–1975)
 * are not modelled; standard Vietnam time is treated as UTC+7.
 */
export function computeBazi(input) {
  const calendar = input?.calendar === 'lunar' ? 'lunar' : 'solar';
  const timeKnown = input?.timeKnown !== false;
  const gender = input?.gender === 'female' ? 'female' : 'male';
  const day = Number(input?.day);
  const month = Number(input?.month);
  const year = Number(input?.year);
  const leap = Boolean(input?.leap);

  let solar;
  let lunar;
  if (calendar === 'lunar') {
    solar = lunarToSolar(day, month, year, leap);
    lunar = { day, month, year, leap };
  } else {
    assertValidSolarDate(day, month, year);
    solar = { day, month, year };
    lunar = solarToLunar(day, month, year);
  }
  if (solar.year < MIN_YEAR || solar.year > MAX_YEAR) {
    throw new RangeError(`Năm dương lịch sau quy đổi phải nằm trong khoảng ${MIN_YEAR}–${MAX_YEAR}.`);
  }

  let clockHour = 12;
  let clockMinute = 0;
  if (timeKnown) {
    clockHour = Number(input?.hour);
    clockMinute = Number(input?.minute ?? 0);
    if (!Number.isInteger(clockHour) || clockHour < 0 || clockHour > 23) {
      throw new RangeError('Giờ sinh phải là số nguyên từ 0 đến 23.');
    }
    if (!Number.isInteger(clockMinute) || clockMinute < 0 || clockMinute > 59) {
      throw new RangeError('Phút sinh phải là số nguyên từ 0 đến 59.');
    }
  }

  const place = resolvePlace(input?.place);
  // UTC birth instant from wall clock + place UTC offset (default UTC+7 for Vietnam).
  const wallUtcLikeMs = Date.UTC(solar.year, solar.month - 1, solar.day, clockHour, clockMinute, 0);
  const birthUtcMs = wallUtcLikeMs - place.utcOffset * 3600000;

  // Local mean solar time for Day and Hour pillars: clock + (longitude - 15 * utcOffset) * 4 minutes.
  // When timeKnown is false, keep the entered solar date at 12:00 without longitude shift (Q4).
  const solarShiftMs = timeKnown ? (place.longitude - 15 * place.utcOffset) * 4 * 60000 : 0;
  const solarWall = new Date(wallUtcLikeMs + solarShiftMs);
  const localSolar = {
    year: solarWall.getUTCFullYear(),
    month: solarWall.getUTCMonth() + 1,
    day: solarWall.getUTCDate(),
    hour: solarWall.getUTCHours(),
    minute: solarWall.getUTCMinutes(),
  };

  // Year & Month pillars switch at exact astronomical solar term UTC instants.
  const lapXuanCurrent = solarTermTime(solar.year, 315);
  const baziYear = birthUtcMs >= lapXuanCurrent ? solar.year : solar.year - 1;
  const yearStemIdx = mod(baziYear - 4, 10);
  const yearBranchIdx = mod(baziYear - 4, 12);

  const jieTimes = JIE_TERMS.map((term, i) => solarTermTime(i === 11 ? baziYear + 1 : baziYear, term.deg));
  jieTimes.push(solarTermTime(baziYear + 1, 315)); // Lap Xuan ending the BaZi year

  let mOffset = 0;
  for (let i = 0; i < 12; i++) {
    if (birthUtcMs >= jieTimes[i] && birthUtcMs < jieTimes[i + 1]) {
      mOffset = i;
      break;
    }
  }
  const prevJieMs = jieTimes[mOffset];
  const nextJieMs = jieTimes[mOffset + 1];
  const nearTerm = Math.min(Math.abs(birthUtcMs - prevJieMs), Math.abs(nextJieMs - birthUtcMs)) <= 30 * 60000;

  // Ngu Ho Don (Five Tigers): Dan month stem starts at Binh(2) for Giap/Ky, Mau(4) for At/Canh, etc.
  const danMonthStem = mod((yearStemIdx % 5) * 2 + 2, 10);
  const monthStemIdx = mod(danMonthStem + mOffset, 10);
  const monthBranchIdx = JIE_TERMS[mOffset].branchIndex;

  // Day pillar rolls over at 23:00 local mean solar time.
  const dayJdn = jdn(localSolar.year, localSolar.month, localSolar.day) + (localSolar.hour >= 23 ? 1 : 0);
  const daySexa = mod(dayJdn + 49, 60);
  const dayStemIdx = daySexa % 10;
  const dayBranchIdx = daySexa % 12;

  const yearPillar = makePillar(yearStemIdx, yearBranchIdx, dayStemIdx);
  const monthPillar = makePillar(monthStemIdx, monthBranchIdx, dayStemIdx);
  const dayPillar = makePillar(dayStemIdx, dayBranchIdx, dayStemIdx, { isDayMaster: true });

  let hourPillar = null;
  if (timeKnown) {
    const hourBranchIdx = Math.floor(((localSolar.hour + 1) % 24) / 2);
    // Ngu Thu Don (Five Rats): Ty hour stem starts at Giap(0) for Giap/Ky, Binh(2) for At/Canh, etc.
    const tyHourStem = (dayStemIdx % 5) * 2;
    const hourStemIdx = mod(tyHourStem + hourBranchIdx, 10);
    hourPillar = makePillar(hourStemIdx, hourBranchIdx, dayStemIdx);
  }

  const pillars = {
    hour: hourPillar,
    day: dayPillar,
    month: monthPillar,
    year: yearPillar,
  };

  const { elements, missingElements, strength } = computeElementsAndStrength(pillars, dayStemIdx);

  // Dai Van (10-year Luck Pillars): start date = birth solar date + startAgeYears*12 + startAgeMonths months
  const yearIsYang = yearStemIdx % 2 === 0;
  const forward = yearIsYang === (gender === 'male');
  const jieDeltaMs = forward ? nextJieMs - birthUtcMs : birthUtcMs - prevJieMs;
  const totalMonths = Math.max(0, Math.round((jieDeltaMs / 86400000) * 4)); // 3 days = 1 year, 1 day = 4 months
  const startAgeYears = Math.floor(totalMonths / 12);
  const startAgeMonths = totalMonths % 12;
  const monthSexa = sexagenaryIndex(monthStemIdx, monthBranchIdx);
  const daiVanPillars = [];
  for (let i = 1; i <= 8; i++) {
    const idx = mod(monthSexa + (forward ? i : -i), 60);
    const p = makePillar(idx % 10, idx % 12, dayStemIdx);
    const age = startAgeYears + (i - 1) * 10;
    const monthsFromBirth = startAgeYears * 12 + startAgeMonths + (i - 1) * 120;
    const startDate = addMonthsToDate(solar, monthsFromBirth);
    const endDate = addMonthsToDate(solar, monthsFromBirth + 120);
    daiVanPillars.push({
      step: i,
      ...p,
      startAge: age,
      startMonths: startAgeMonths,
      startDate,
      endDate,
      startYear: startDate.year,
      endYear: endDate.year,
    });
  }

  return {
    calendar,
    gender,
    timeKnown,
    nearTerm,
    solarDate: solar,
    lunarDate: lunar,
    clockTime: timeKnown ? { hour: clockHour, minute: clockMinute } : null,
    localSolarTime: localSolar,
    place,
    pillars,
    dayMaster: STEMS[dayStemIdx],
    elements,
    missingElements,
    strength,
    daiVan: {
      forward,
      direction: forward ? 'Thuận' : 'Nghịch',
      startAgeYears,
      startAgeMonths,
      pillars: daiVanPillars,
    },
  };
}
