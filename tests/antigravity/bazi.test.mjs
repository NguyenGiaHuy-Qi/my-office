import test from 'node:test';
import assert from 'node:assert/strict';

import {
  jdn,
  jdnToDate,
  lunarToSolar,
  newMoonJd,
  solarTermTime,
  solarToLunar,
} from '../../src/shared/bazi/calendar.js';
import { CUSTOM_PLACE_ID, PLACES, VN_PLACES, resolvePlace } from '../../src/shared/bazi/places.js';
import { computeBazi, findCurrentDaiVan, napAmOf, thapThanOf } from '../../src/shared/bazi/pillars.js';
import { quickReading } from '../../src/shared/bazi/reading.js';

const sumElements = (elements) => Object.values(elements).reduce((a, b) => a + b, 0);

test('1. 2000-01-01 12:00, Ha Noi, male matches reference four pillars (before Lap Xuan 2000)', () => {
  const res = computeBazi({
    calendar: 'solar',
    day: 1,
    month: 1,
    year: 2000,
    hour: 12,
    minute: 0,
    timeKnown: true,
    gender: 'male',
    place: 'Hà Nội',
  });
  assert.equal(res.pillars.year.name, 'Kỷ Mão');
  assert.equal(res.pillars.month.name, 'Bính Tý');
  assert.equal(res.pillars.day.name, 'Mậu Ngọ');
  assert.equal(res.pillars.hour.name, 'Mậu Ngọ');
});

test('2. 1949-10-01 with time unknown produces day Giap Ty and no hour pillar', () => {
  assert.equal((jdn(1949, 10, 1) + 49) % 60, 0);
  const res = computeBazi({
    calendar: 'solar',
    day: 1,
    month: 10,
    year: 1949,
    timeKnown: false,
    gender: 'male',
    place: 'Hà Nội',
  });
  assert.equal(res.pillars.day.name, 'Giáp Tý');
  assert.equal(res.pillars.hour, null);
  assert.equal(res.clockTime, null);
  assert.equal(res.localSolarTime.hour, 12);
});

test('3 & 3b. 2026-11-28/29 23:00 day rollover checks (Ha Noi + zero-shift 105.0E UTC+7)', () => {
  const hnLate = computeBazi({
    calendar: 'solar',
    day: 28,
    month: 11,
    year: 2026,
    hour: 23,
    minute: 57,
    timeKnown: true,
    gender: 'female',
    place: 'Hà Nội',
  });
  assert.equal(hnLate.pillars.year.name, 'Bính Ngọ');
  assert.equal(hnLate.pillars.month.name, 'Kỷ Hợi');
  assert.equal(hnLate.pillars.day.name, 'Đinh Mùi');
  assert.equal(hnLate.pillars.hour.name, 'Canh Tý');

  const meridian = { id: CUSTOM_PLACE_ID, name: '105°E', longitude: 105.0, utcOffset: 7 };
  const before23 = computeBazi({
    calendar: 'solar',
    day: 28,
    month: 11,
    year: 2026,
    hour: 22,
    minute: 59,
    timeKnown: true,
    gender: 'male',
    place: meridian,
  });
  assert.equal(before23.pillars.day.name, 'Bính Ngọ');
  assert.equal(before23.pillars.hour.name, 'Kỷ Hợi');

  const at23 = computeBazi({
    calendar: 'solar',
    day: 28,
    month: 11,
    year: 2026,
    hour: 23,
    minute: 0,
    timeKnown: true,
    gender: 'male',
    place: meridian,
  });
  assert.equal(at23.pillars.day.name, 'Đinh Mùi');
  assert.equal(at23.pillars.hour.name, 'Canh Tý');

  const afterMidnight = computeBazi({
    calendar: 'solar',
    day: 29,
    month: 11,
    year: 2026,
    hour: 0,
    minute: 30,
    timeKnown: true,
    gender: 'male',
    place: meridian,
  });
  assert.equal(afterMidnight.pillars.day.name, 'Đinh Mùi');
  assert.equal(afterMidnight.pillars.hour.name, 'Canh Tý');
});

test('4. Lap Xuan transition on 1984-02-03 vs 1984-02-05 switches Year and Month pillars', () => {
  const afterLx = computeBazi({
    calendar: 'solar',
    day: 5,
    month: 2,
    year: 1984,
    hour: 10,
    minute: 0,
    timeKnown: true,
    gender: 'male',
    place: 'Hà Nội',
  });
  assert.equal(afterLx.pillars.year.name, 'Giáp Tý');
  assert.equal(afterLx.pillars.month.name, 'Bính Dần');

  const beforeLx = computeBazi({
    calendar: 'solar',
    day: 3,
    month: 2,
    year: 1984,
    hour: 10,
    minute: 0,
    timeKnown: true,
    gender: 'male',
    place: 'Hà Nội',
  });
  assert.equal(beforeLx.pillars.year.name, 'Quý Hợi');
  assert.equal(beforeLx.pillars.month.name, 'Ất Sửu');

  // nearTerm triggers within 30 minutes of Lap Xuan 1984
  const lx1984 = solarTermTime(1984, 315);
  const nearDate = new Date(lx1984 + 7 * 3600000 - 15 * 60000);
  const nearRes = computeBazi({
    calendar: 'solar',
    day: nearDate.getUTCDate(),
    month: nearDate.getUTCMonth() + 1,
    year: nearDate.getUTCFullYear(),
    hour: nearDate.getUTCHours(),
    minute: nearDate.getUTCMinutes(),
    timeKnown: true,
    gender: 'male',
    place: { id: CUSTOM_PLACE_ID, name: '105°E', longitude: 105.0, utcOffset: 7 },
  });
  assert.equal(nearRes.nearTerm, true);
});

test('5. Vietnamese lunar <-> solar conversions (including Tet 1985 UTC+7, impossible dates, and 200 random round-trips)', () => {
  assert.deepEqual(lunarToSolar(1, 1, 2024, false), { year: 2024, month: 2, day: 10 });
  assert.deepEqual(solarToLunar(10, 2, 2024), { day: 1, month: 1, year: 2024, leap: false });

  assert.deepEqual(lunarToSolar(1, 1, 2025, false), { year: 2025, month: 1, day: 29 });
  assert.deepEqual(solarToLunar(29, 1, 2025), { day: 1, month: 1, year: 2025, leap: false });

  assert.deepEqual(lunarToSolar(1, 1, 2026, false), { year: 2026, month: 2, day: 17 });
  assert.deepEqual(solarToLunar(17, 2, 2026), { day: 1, month: 1, year: 2026, leap: false });

  // Vietnam Tet 1985 is 1985-01-21 (UTC+7 difference vs China's 1985-02-20)
  assert.deepEqual(lunarToSolar(1, 1, 1985, false), { year: 1985, month: 1, day: 21 });
  assert.deepEqual(solarToLunar(21, 1, 1985), { day: 1, month: 1, year: 1985, leap: false });

  // 2025 has leap month 6, NOT leap month 5; 2024 has no leap month; Lunar Month 2 of 2025 (Feb 28 - Mar 28) has 29 days
  assert.throws(() => lunarToSolar(1, 6, 2024, true), /không có tháng nhuận/);
  assert.throws(() => lunarToSolar(1, 5, 2025, true), /không có tháng 5 nhuận/);
  assert.throws(() => lunarToSolar(30, 2, 2025, false), /chỉ có 29 ngày/);
  assert.doesNotThrow(() => lunarToSolar(1, 6, 2025, true));

  // Deterministic LCG over 200 random dates from 1901 to 2099
  let seed = 0x5f3759df;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const startMs = Date.UTC(1901, 0, 1);
  const endMs = Date.UTC(2099, 11, 31);
  for (let i = 0; i < 200; i++) {
    const dt = new Date(startMs + Math.floor(nextRand() * (endMs - startMs)));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    const lunar = solarToLunar(d, m, y);
    const back = lunarToSolar(lunar.day, lunar.month, lunar.year, lunar.leap);
    assert.deepEqual(back, { year: y, month: m, day: d });
  }
});

test('6. Nap Am table matches classic pairs', () => {
  assert.equal(napAmOf(0, 0), 'Hải Trung Kim');    // Giap Ty
  assert.equal(napAmOf(2, 2), 'Lô Trung Hỏa');    // Binh Dan
  assert.equal(napAmOf(6, 6), 'Lộ Bàng Thổ');     // Canh Ngo
  assert.equal(napAmOf(8, 10), 'Đại Hải Thủy');   // Nham Tuat
});

test('7. Thap Than with Day Master Mau (4) matches standard relationships', () => {
  assert.equal(thapThanOf(4, 0), 'Thất Sát');     // Giap
  assert.equal(thapThanOf(4, 1), 'Chính Quan');   // At
  assert.equal(thapThanOf(4, 6), 'Thực Thần');    // Canh
  assert.equal(thapThanOf(4, 9), 'Chính Tài');    // Quy
  assert.equal(thapThanOf(4, 4), 'Tỷ Kiên');
  assert.equal(thapThanOf(4, 5), 'Kiếp Tài');
  assert.equal(thapThanOf(4, 2), 'Thiên Ấn');
  assert.equal(thapThanOf(4, 3), 'Chính Ấn');
});

test('8. Five-element percentages always sum to 100 (+-0.1) for known and unknown times', () => {
  const known = computeBazi({
    calendar: 'solar',
    day: 15,
    month: 8,
    year: 1995,
    hour: 9,
    minute: 30,
    timeKnown: true,
    gender: 'female',
    place: 'TP. Hồ Chí Minh',
  });
  assert.ok(Math.abs(sumElements(known.elements) - 100) <= 0.1);

  const unknown = computeBazi({
    calendar: 'lunar',
    day: 10,
    month: 3,
    year: 1990,
    timeKnown: false,
    gender: 'male',
    place: 'Đà Nẵng',
  });
  assert.ok(Math.abs(sumElements(unknown.elements) - 100) <= 0.1);
});

test('9. Dai Van direction follows year polarity and gender, with 8 pillars and valid start age', () => {
  // 1984 is Giap Ty (Yang Giap)
  const male = computeBazi({
    calendar: 'solar',
    day: 5,
    month: 2,
    year: 1984,
    hour: 10,
    minute: 0,
    timeKnown: true,
    gender: 'male',
    place: 'Hà Nội',
  });
  assert.equal(male.daiVan.forward, true);
  assert.equal(male.daiVan.direction, 'Thuận');
  assert.equal(male.daiVan.pillars.length, 8);
  assert.ok(male.daiVan.startAgeYears >= 0 && male.daiVan.startAgeYears <= 10);
  assert.equal(male.daiVan.pillars[0].name, 'Đinh Mão');

  const female = computeBazi({
    calendar: 'solar',
    day: 5,
    month: 2,
    year: 1984,
    hour: 10,
    minute: 0,
    timeKnown: true,
    gender: 'female',
    place: 'Hà Nội',
  });
  assert.equal(female.daiVan.forward, false);
  assert.equal(female.daiVan.direction, 'Nghịch');
  assert.equal(female.daiVan.pillars.length, 8);
  assert.ok(female.daiVan.startAgeYears >= 0 && female.daiVan.startAgeYears <= 10);
  assert.equal(female.daiVan.pillars[0].name, 'Ất Sửu');
});

test('10. Longitude correction across boundary changes hour/day pillars and custom UTC meridian works', () => {
  // 22:50 UTC+7: Ca Mau (105.2E -> 22:50 Hoi/same day) vs 110E UTC+7 (+20 min -> 23:10 Ty/next day)
  const cmNight = computeBazi({
    calendar: 'solar',
    day: 28,
    month: 11,
    year: 2026,
    hour: 22,
    minute: 50,
    timeKnown: true,
    gender: 'male',
    place: 'Cà Mau',
  });
  const eastNight = computeBazi({
    calendar: 'solar',
    day: 28,
    month: 11,
    year: 2026,
    hour: 22,
    minute: 50,
    timeKnown: true,
    gender: 'male',
    place: { id: CUSTOM_PLACE_ID, name: 'Ngoài VN 110°E', longitude: 110.0, utcOffset: 7 },
  });
  assert.equal(cmNight.pillars.hour.branch, 'Hợi');
  assert.equal(eastNight.pillars.hour.branch, 'Tý');
  assert.notEqual(cmNight.pillars.day.name, eastNight.pillars.day.name);

  // 00:30 in Ca Mau (UTC+7 -> 00:30 Ty) vs manual 110E at UTC+6 (+80 min -> 01:50 Suu)
  const cmMorning = computeBazi({
    calendar: 'solar',
    day: 1,
    month: 5,
    year: 2025,
    hour: 0,
    minute: 30,
    timeKnown: true,
    gender: 'female',
    place: 'Cà Mau',
  });
  const eastMorning = computeBazi({
    calendar: 'solar',
    day: 1,
    month: 5,
    year: 2025,
    hour: 0,
    minute: 30,
    timeKnown: true,
    gender: 'female',
    place: { id: CUSTOM_PLACE_ID, name: '110°E UTC+6', longitude: 110.0, utcOffset: 6 },
  });
  assert.equal(cmMorning.pillars.hour.branch, 'Tý');
  assert.equal(eastMorning.pillars.hour.branch, 'Sửu');
});

test('11. Places list contains all 63 VN provinces/cities with Ha Noi and TP.HCM first, plus reading text output', () => {
  assert.equal(VN_PLACES.length, 63);
  assert.equal(VN_PLACES[0].name, 'Hà Nội');
  assert.equal(VN_PLACES[1].name, 'TP. Hồ Chí Minh');
  assert.equal(PLACES.length, 64);
  assert.equal(PLACES[63].id, CUSTOM_PLACE_ID);
  assert.equal(resolvePlace('Cà Mau').longitude, 105.2);

  const sample = computeBazi({
    calendar: 'lunar',
    day: 1,
    month: 1,
    year: 2024,
    hour: 8,
    minute: 15,
    timeKnown: true,
    gender: 'female',
    place: 'TP. Hồ Chí Minh',
  });
  const text = quickReading(sample, new Date('2026-06-01T12:00:00Z'));
  const paragraphs = text.split(/\n\n+/);
  assert.ok(paragraphs.length >= 3 && paragraphs.length <= 5);
  assert.equal(text.endsWith('Chỉ mang tính tham khảo, giải trí.'), true);
});

test('12. (Q1) newMoonJd within 5 min of reference UTC instants, 9 leap months, 3 non-leap years, and 3 Tet dates', () => {
  const jdToMs = (jd) => (jd - 2440587.5) * 86400000;
  for (const [k, expectedUtcMs, label] of [
    [0, Date.UTC(1900, 0, 1, 13, 52, 0), '1900-01-01'],
    [1237, Date.UTC(2000, 0, 6, 18, 14, 0), '2000-01-06'],
    [1537, Date.UTC(2024, 3, 8, 18, 21, 0), '2024-04-08'],
  ]) {
    const diffMs = Math.abs(jdToMs(newMoonJd(k)) - expectedUtcMs);
    assert.ok(diffMs <= 5 * 60000, `newMoonJd(${k}) [${label}] off by ${(diffMs / 60000).toFixed(2)} min`);
  }

  for (const [year, month] of [
    [1985, 2], [2012, 4], [2014, 9], [2017, 6], [2020, 4],
    [2023, 2], [2025, 6], [2028, 5], [2033, 11],
  ]) {
    const solar = lunarToSolar(15, month, year, true);
    assert.deepEqual(solarToLunar(solar.day, solar.month, solar.year), { day: 15, month, year, leap: true });
  }

  for (const year of [1984, 2024, 2026]) {
    for (let month = 1; month <= 12; month++) {
      assert.throws(() => lunarToSolar(1, month, year, true));
    }
  }

  for (const [year, month, day] of [[1968, 1, 29], [2007, 2, 17], [2030, 2, 2]]) {
    assert.deepEqual(solarToLunar(day, month, year), { day: 1, month: 1, year, leap: false });
    assert.deepEqual(lunarToSolar(1, 1, year, false), { year, month, day });
  }
});

test('13. (Q2) solarToLunar 1900-02-01..2100-11-30 continuous days 1..30 and exact round-trip (incl. 2054-05-07 & 2062-04-09)', () => {
  for (const [y, m, d] of [[2054, 5, 7], [2062, 4, 9]]) {
    const lunar = solarToLunar(d, m, y);
    assert.ok(lunar.day >= 1 && lunar.day <= 30, `${y}-${m}-${d} produced invalid day ${lunar.day}`);
    assert.deepEqual(lunarToSolar(lunar.day, lunar.month, lunar.year, lunar.leap), { year: y, month: m, day: d });
  }

  const startJd = jdn(1900, 2, 1);
  const endJd = jdn(2100, 11, 30);
  let prev = null;
  for (let jd = startJd; jd <= endJd; jd++) {
    const { year, month, day } = jdnToDate(jd);
    const lunar = solarToLunar(day, month, year);
    assert.ok(lunar.day >= 1 && lunar.day <= 30, `${year}-${month}-${day} invalid lunar day ${lunar.day}`);
    assert.ok(lunar.month >= 1 && lunar.month <= 12, `${year}-${month}-${day} invalid lunar month ${lunar.month}`);
    const back = lunarToSolar(lunar.day, lunar.month, lunar.year, lunar.leap);
    assert.deepEqual(back, { year, month, day });
    if (prev) {
      const sameMonthNext =
        lunar.day === prev.day + 1 &&
        lunar.month === prev.month &&
        lunar.year === prev.year &&
        lunar.leap === prev.leap;
      const rolledMonth = lunar.day === 1 && (prev.day === 29 || prev.day === 30);
      assert.ok(sameMonthNext || rolledMonth, `Discontinuity at ${year}-${month}-${day}`);
    }
    prev = lunar;
  }
});

test('14. (Q3) Dai Van tracks exact startDate boundaries for 1990-11-20 10:00 Ha Noi male and quickReading', () => {
  const res = computeBazi({
    calendar: 'solar',
    day: 20,
    month: 11,
    year: 1990,
    hour: 10,
    minute: 0,
    timeKnown: true,
    gender: 'male',
    place: 'Hà Nội',
  });
  const firstDv = res.daiVan.pillars[0];
  assert.equal(firstDv.startYear, 1996);
  assert.equal(firstDv.startDate.year, 1996);

  const vnNoon = (d, addDays = 0) => new Date(Date.UTC(d.year, d.month - 1, d.day + addDays, 5, 0, 0));
  const beforeFirst = vnNoon(firstDv.startDate, -1);
  assert.equal(findCurrentDaiVan(res, beforeFirst), null);
  assert.match(quickReading(res, beforeFirst), /chưa bước vào đại vận đầu tiên/);

  const onFirst = vnNoon(firstDv.startDate, 0);
  assert.equal(findCurrentDaiVan(res, onFirst), firstDv);
  assert.match(quickReading(res, onFirst), new RegExp(`đang ở đại vận ${firstDv.name}`));

  const fourthDv = res.daiVan.pillars[3];
  assert.equal(findCurrentDaiVan(res, vnNoon(fourthDv.startDate, -1)), res.daiVan.pillars[2]);
  assert.equal(findCurrentDaiVan(res, vnNoon(fourthDv.startDate, 0)), fourthDv);
});

test('15. (Q4) timeKnown=false ignores longitude shift even for large western offsets', () => {
  const res = computeBazi({
    calendar: 'solar',
    day: 1,
    month: 10,
    year: 1949,
    timeKnown: false,
    gender: 'male',
    place: { id: CUSTOM_PLACE_ID, name: 'Far West -120°', longitude: -120, utcOffset: 7 },
  });
  assert.equal(res.pillars.day.name, 'Giáp Tý');
  assert.equal(res.pillars.hour, null);
  assert.deepEqual(res.localSolarTime, { year: 1949, month: 10, day: 1, hour: 12, minute: 0 });
});

test('16. (Q5) resolvePlace rejects blank, whitespace, null, undefined, and boolean custom coordinates', () => {
  for (const bad of [
    {},
    { id: CUSTOM_PLACE_ID },
    { id: CUSTOM_PLACE_ID, longitude: '' },
    { id: CUSTOM_PLACE_ID, longitude: '   ' },
    { id: CUSTOM_PLACE_ID, longitude: null },
    { id: CUSTOM_PLACE_ID, longitude: undefined },
    { id: CUSTOM_PLACE_ID, longitude: true },
    { id: CUSTOM_PLACE_ID, longitude: 105, utcOffset: '' },
    { id: CUSTOM_PLACE_ID, longitude: 105, utcOffset: '  ' },
    { id: CUSTOM_PLACE_ID, longitude: 105, utcOffset: null },
  ]) {
    assert.throws(() => resolvePlace(bad), RangeError);
  }
  assert.equal(resolvePlace({ id: CUSTOM_PLACE_ID, longitude: 110 }).utcOffset, 7);
  const ny = resolvePlace({ id: CUSTOM_PLACE_ID, longitude: -74.0, utcOffset: -5 });
  assert.equal(ny.longitude, -74);
  assert.equal(ny.utcOffset, -5);
});
