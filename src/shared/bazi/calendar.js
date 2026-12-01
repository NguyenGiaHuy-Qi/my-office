// Astronomy and Vietnamese lunar/solar calendar conversions (1900–2100).
// Low-precision solar longitude formula (Meeus Ch. 25) and Ho Ngoc Duc's new-moon algorithm (UTC+7).

export const MIN_YEAR = 1900;
export const MAX_YEAR = 2100;

const DAY_MS = 86400000;
const J1970 = 2440587.5;
const J2000 = 2451545.0;
const RAD = Math.PI / 180;

// The 12 "tiet" (jie) solar terms starting the 12 BaZi solar months, from Lap Xuan (Dan) to Tieu Han (Suu).
export const JIE_TERMS = [
  { name: 'Lập Xuân', deg: 315, branchIndex: 2 },
  { name: 'Kinh Trập', deg: 345, branchIndex: 3 },
  { name: 'Thanh Minh', deg: 15, branchIndex: 4 },
  { name: 'Lập Hạ', deg: 45, branchIndex: 5 },
  { name: 'Mang Chủng', deg: 75, branchIndex: 6 },
  { name: 'Tiểu Thử', deg: 105, branchIndex: 7 },
  { name: 'Lập Thu', deg: 135, branchIndex: 8 },
  { name: 'Bạch Lộ', deg: 165, branchIndex: 9 },
  { name: 'Hàn Lộ', deg: 195, branchIndex: 10 },
  { name: 'Lập Đông', deg: 225, branchIndex: 11 },
  { name: 'Đại Tuyết', deg: 255, branchIndex: 0 },
  { name: 'Tiểu Hàn', deg: 285, branchIndex: 1 },
];

/** Integer Julian Day Number at noon UT for Gregorian (y, m, d). */
export function jdn(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return (
    d +
    Math.floor((153 * mm + 2) / 5) +
    365 * yy +
    Math.floor(yy / 4) -
    Math.floor(yy / 100) +
    Math.floor(yy / 400) -
    32045
  );
}

/** Inverse of `jdn` returning Gregorian `{ year, month, day }`. */
export function jdnToDate(jd) {
  let b;
  let c;
  if (jd > 2299160) {
    const a = jd + 32044;
    b = Math.floor((4 * a + 3) / 146097);
    c = a - Math.floor((146097 * b) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

/** Validate a Gregorian calendar date within MIN_YEAR..MAX_YEAR. */
export function assertValidSolarDate(day, month, year) {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
    throw new RangeError(`Năm dương lịch phải nằm trong khoảng ${MIN_YEAR}–${MAX_YEAR}.`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError('Tháng dương lịch phải từ 1 đến 12.');
  }
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new RangeError('Ngày dương lịch phải từ 1 đến 31.');
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    throw new RangeError(`Ngày dương lịch ${day}/${month}/${year} không tồn tại.`);
  }
}

/** Convert a UTC ms timestamp to fractional Julian Date. */
export function utcMsToJd(utcMs) {
  return utcMs / DAY_MS + J1970;
}

/** Apparent ecliptic longitude of the sun in degrees [0, 360) at fractional Julian Date `jd` (Meeus low-precision). */
export function sunLongitudeDeg(jd) {
  const T = (jd - J2000) / 36525;
  const T2 = T * T;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T2;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T2;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T2) * Math.sin(M * RAD) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * M * RAD) +
    0.000289 * Math.sin(3 * M * RAD);
  const omega = 125.04 - 1934.136 * T;
  const theta = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  return ((theta % 360) + 360) % 360;
}

function wrapSigned180(deg) {
  const d = ((deg % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

/**
 * UTC instant (ms timestamp) when the sun reaches `longitudeDeg` in Gregorian `year`,
 * solved by root-finding to well within 1 minute of the formula's own root (approx. +-15 min real-world accuracy).
 */
export function solarTermTime(year, longitudeDeg) {
  const target = ((longitudeDeg % 360) + 360) % 360;
  const jan1Ms = Date.UTC(year, 0, 1, 0, 0, 0);
  const deltaDeg = (target - sunLongitudeDeg(utcMsToJd(jan1Ms)) + 360) % 360;
  let t = jan1Ms + (deltaDeg / 360) * 365.2422 * DAY_MS;
  for (let i = 0; i < 10; i++) {
    const err = wrapSigned180(sunLongitudeDeg(utcMsToJd(t)) - target);
    if (Math.abs(err) < 1e-5) break;
    t -= (err / 0.98564736) * DAY_MS;
  }
  return Math.round(t);
}

// Meeus Ch. 49 new moon Julian Date (k = 0 on 1900-01-01).
export function newMoonJd(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * RAD);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let c1 = (0.1734 - 0.000393 * T) * Math.sin(M * RAD) + 0.0021 * Math.sin(2 * M * RAD);
  c1 = c1 - 0.4068 * Math.sin(Mpr * RAD) + 0.0161 * Math.sin(2 * Mpr * RAD);
  c1 = c1 - 0.0004 * Math.sin(3 * Mpr * RAD);
  c1 = c1 + 0.0104 * Math.sin(2 * F * RAD) - 0.0051 * Math.sin((M + Mpr) * RAD);
  c1 = c1 - 0.0074 * Math.sin((M - Mpr) * RAD) + 0.0004 * Math.sin((2 * F + M) * RAD);
  c1 = c1 - 0.0004 * Math.sin((2 * F - M) * RAD) - 0.0006 * Math.sin((2 * F + Mpr) * RAD);
  c1 = c1 + 0.0010 * Math.sin((2 * F - Mpr) * RAD) + 0.0005 * Math.sin((2 * Mpr + M) * RAD);
  const deltaT =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return jd1 + c1 - deltaT;
}

function getNewMoonDay(k, timeZone = 7) {
  return Math.floor(newMoonJd(k) + 0.5 + timeZone / 24);
}

function getSunLongitudeSector(dayNumber, timeZone = 7) {
  return Math.floor(sunLongitudeDeg(dayNumber - 0.5 - timeZone / 24) / 30);
}

function getLunarMonth11(yy, timeZone = 7) {
  const off = jdn(yy, 12, 31) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  if (getSunLongitudeSector(nm, timeZone) >= 9) nm = getNewMoonDay(k - 1, timeZone);
  return nm;
}

function getLeapMonthOffset(a11, timeZone = 7) {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitudeSector(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitudeSector(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

/** Convert Gregorian (d, m, y) to Vietnamese lunar `{ day, month, year, leap }` (UTC+7). */
export function solarToLunar(d, m, y) {
  assertValidSolarDate(d, m, y);
  const timeZone = 7;
  const dayNumber = jdn(y, m, d);
  let k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853) + 1;
  let monthStart = getNewMoonDay(k, timeZone);
  while (monthStart > dayNumber) {
    k -= 1;
    monthStart = getNewMoonDay(k, timeZone);
  }
  let a11 = getLunarMonth11(y, timeZone);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = y;
    a11 = getLunarMonth11(y - 1, timeZone);
  } else {
    lunarYear = y + 1;
    b11 = getLunarMonth11(y + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap };
}

/**
 * Convert Vietnamese lunar (d, m, y, leap) to Gregorian `{ day, month, year }` (UTC+7).
 * Throws a descriptive RangeError on impossible dates, days exceeding month length, or nonexistent leap months.
 */
export function lunarToSolar(d, m, y, leap = false) {
  if (!Number.isInteger(y) || y < MIN_YEAR || y > MAX_YEAR) {
    throw new RangeError(`Năm âm lịch phải nằm trong khoảng ${MIN_YEAR}–${MAX_YEAR}.`);
  }
  if (!Number.isInteger(m) || m < 1 || m > 12) {
    throw new RangeError('Tháng âm lịch phải từ 1 đến 12.');
  }
  if (!Number.isInteger(d) || d < 1 || d > 30) {
    throw new RangeError('Ngày âm lịch phải từ 1 đến 30.');
  }
  const isLeap = Boolean(leap);
  const timeZone = 7;
  let a11;
  let b11;
  if (m < 11) {
    a11 = getLunarMonth11(y - 1, timeZone);
    b11 = getLunarMonth11(y, timeZone);
  } else {
    a11 = getLunarMonth11(y, timeZone);
    b11 = getLunarMonth11(y + 1, timeZone);
  }
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = m - 11;
  if (off < 0) off += 12;
  const hasLeap = b11 - a11 > 365;
  if (hasLeap) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth <= 0) leapMonth += 12;
    if (isLeap && m !== leapMonth) {
      throw new RangeError(`Năm ${y} âm lịch không có tháng ${m} nhuận (tháng nhuận là tháng ${leapMonth}).`);
    }
    if (off >= leapOff || (isLeap && m === leapMonth)) off += 1;
  } else if (isLeap) {
    throw new RangeError(`Năm ${y} âm lịch không có tháng nhuận.`);
  }
  const monthStart = getNewMoonDay(k + off, timeZone);
  const monthLength = getNewMoonDay(k + off + 1, timeZone) - monthStart;
  if (d > monthLength) {
    throw new RangeError(`Tháng ${m}${isLeap ? ' nhuận' : ''} năm ${y} âm lịch chỉ có ${monthLength} ngày.`);
  }
  return jdnToDate(monthStart + d - 1);
}
