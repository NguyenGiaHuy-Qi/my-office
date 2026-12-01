# Task T6: the Secretary's skill, "Coi bát tự" (BaZi / Four Pillars), as a quick reading

You continue in the same worktree (T1–T5 are here, including round 4: the secretary is always present and strolls). The user, in Vietnamese, asked:
- Develop the secretary's bát tự skill as a QUICK reading. The only inputs are:
  - date of birth;
  - time of birth;
  - gender;
  - place of birth;
  - whether the date is solar (dương lịch) or lunar (âm lịch).
- When the user clicks the secretary in the office:
  - the camera zooms in a little towards her;
  - a panel appears, split into two sides: one side is the input form, the other an illustration/result;
  - the design may take inspiration from https://huyenco.vn/bat-tu.

What that reference looks like (the lead engineer checked it; do NOT copy its text, code or assets):
- A dark, starry background with gold accents.
- The form on the left:
  - Giới tính: Nam/Nữ segmented control;
  - Ngày sinh: Ngày / Tháng / Năm fields, with a Dương lịch / Âm lịch toggle;
  - Giờ sinh: Giờ : Phút, with a "Không rõ" option;
  - Nơi sinh: a province select;
  - a gold primary button "Lập Bát Tự".
- On the right, four tall pillar cards in the order GIỜ · NGÀY · THÁNG · NĂM:
  - each shows the heavenly stem (top) and the earthly branch (bottom), coloured by element (Mộc green, Hỏa red, Thổ ochre/brown, Kim light grey/gold, Thủy blue), with the nạp âm name under it;
  - before any input, the cards show the pillars of the CURRENT moment (Vietnam time).

## Part A: the BaZi engine, `src/shared/bazi/` (pure JS, no DOM, no dependencies, fully unit-tested)

### A1. Astronomy and calendar, `calendar.js`
- `jdn(y, m, d)`: the Julian day number of a Gregorian date.
- The sun's apparent ecliptic longitude at a Julian date (Meeus low-precision formula, as used by the well-known Hồ Ngọc Đức Vietnamese lunar calendar algorithm).
- `solarTermTime(year, longitudeDeg)`: the UTC instant (a ms timestamp) when the sun reaches that longitude, by root finding to within 1 minute of the formula's own root. The low-precision formula itself may be off by several minutes up to about a quarter of an hour, so do NOT claim minute accuracy. Return `nearTerm: true` from computeBazi when the birth instant is within 30 minutes of a jie, and show a note in the panel that the month (or year) pillar may differ.
- The 12 "tiết" (jie) that start the months: Lập Xuân 315°, Kinh Trập 345°, Thanh Minh 15°, Lập Hạ 45°, Mang Chủng 75°, Tiểu Thử 105°, Lập Thu 135°, Bạch Lộ 165°, Hàn Lộ 195°, Lập Đông 225°, Đại Tuyết 255°, Tiểu Hàn 285°.
- Vietnamese lunar ↔ solar conversion with timezone +7, using the standard new-moon algorithm (Hồ Ngọc Đức): `lunarToSolar(d, m, y, leap)` and `solarToLunar(d, m, y)`, which returns `{ day, month, year, leap }`. Throw a clear error on an impossible lunar date (e.g. day 30 in a 29-day month, or a leap month that does not exist that year).
- Supported range: 1900–2100.

### A2. The four pillars, `pillars.js`
`computeBazi({ calendar: 'solar'|'lunar', day, month, year, leap?, hour?, minute?, timeKnown: boolean, gender: 'male'|'female', place })` returns everything below.

- **Time zone and true solar time.**
  - Treat the clock time as UTC+7. `place` gives a longitude.
  - Local mean solar time = clock time + (longitude − 105°) × 4 minutes. Use this local time for the HOUR and DAY pillars.
  - Year and month pillars change at the exact solar-term INSTANT (UTC), compared with the birth instant.
  - Document in a comment that historical zone changes (e.g. UTC+8 in the South 1960–1975) are not modelled.
- **Year pillar:** it changes at Lập Xuân, not on 1 January and not at Tết. Stem index (year − 4) mod 10, branch index (year − 4) mod 12, using the year in which the most recent Lập Xuân happened.
- **Month pillar:**
  - the branch comes from the most recent jie: Dần from Lập Xuân, Mão from Kinh Trập, … Sửu from Tiểu Hàn;
  - the stem by the "ngũ hổ độn" rule: the first (Dần) month's stem is Bính for Giáp/Kỷ years, Mậu for Ất/Canh, Canh for Bính/Tân, Nhâm for Đinh/Nhâm, Giáp for Mậu/Quý, and the stems step on from there.
- **Day pillar:**
  - the sexagenary index is `(jdn + 49) mod 60`, with 0 = Giáp Tý;
  - stem = index mod 10, branch = index mod 12;
  - convention: the day changes at 23:00 local solar time. A birth from 23:00 to 23:59 belongs to the NEXT day.
- **Hour pillar:**
  - the branch is Tý for 23:00–00:59, Sửu for 01:00–02:59, and so on;
  - the stem by the "ngũ thử độn" rule from the (possibly next) day stem: the Tý hour stem is Giáp for Giáp/Kỷ days, Bính for Ất/Canh, Mậu for Bính/Tân, Canh for Đinh/Nhâm, Nhâm for Mậu/Quý.
  - If `timeKnown` is false: there is no hour pillar, and the day uses 12:00.
- **Names:**
  - stems: Giáp Ất Bính Đinh Mậu Kỷ Canh Tân Nhâm Quý;
  - branches: Tý Sửu Dần Mão Thìn Tỵ Ngọ Mùi Thân Dậu Tuất Hợi;
  - elements: stems Giáp/Ất Mộc, Bính/Đinh Hỏa, Mậu/Kỷ Thổ, Canh/Tân Kim, Nhâm/Quý Thủy; yin/yang alternating, starting with Giáp yang;
  - branch elements: Tý Thủy, Sửu Thổ, Dần Mộc, Mão Mộc, Thìn Thổ, Tỵ Hỏa, Ngọ Hỏa, Mùi Thổ, Thân Kim, Dậu Kim, Tuất Thổ, Hợi Thủy.
- **Tàng can (hidden stems), standard Tử Bình:**
  - Tý: Quý
  - Sửu: Kỷ Quý Tân
  - Dần: Giáp Bính Mậu
  - Mão: Ất
  - Thìn: Mậu Ất Quý
  - Tỵ: Bính Canh Mậu
  - Ngọ: Đinh Kỷ
  - Mùi: Kỷ Đinh Ất
  - Thân: Canh Nhâm Mậu
  - Dậu: Tân
  - Tuất: Mậu Tân Đinh
  - Hợi: Nhâm Giáp
- **Nạp âm:** the standard 60-pair table, 30 names, e.g. Giáp Tý / Ất Sửu = Hải Trung Kim, …, Nhâm Tuất / Quý Hợi = Đại Hải Thủy. Write the full table and test several entries.
- **Thập thần** of every stem, visible and hidden, relative to the Day Master (nhật chủ, the day stem):
  - same element, same polarity = Tỷ Kiên; different polarity = Kiếp Tài;
  - DM produces it: Thực Thần (same polarity) / Thương Quan;
  - DM controls it: Thiên Tài / Chính Tài;
  - it controls DM: Thất Sát / Chính Quan;
  - it produces DM: Thiên Ấn / Chính Ấn.
- **Five-element ratio:**
  - each visible stem has weight 1;
  - each branch spreads weight 1 over its hidden stems: 1.0 for one stem; 0.7/0.3 for two; 0.6/0.3/0.1 for three;
  - return per-element percentages that sum to 100.
- **Strength (quick view only):**
  - support = the weight of the DM's own element + the element that produces it, with the MONTH branch's weight doubled;
  - "Thân vượng" if support ≥ 55%, "Thân nhược" if ≤ 40%, otherwise "Trung hòa".
  - Also list missing elements (0%).
- **Đại vận:**
  - forward if (the year stem is yang and male) or (yin and female), otherwise backward;
  - the start age = the time from birth to the next jie (forward) or from the previous jie (backward), with 3 days = 1 year (the remainder in months: 1 day = 4 months);
  - 8 luck pillars stepping from the month pillar (+1 forward, −1 backward), each with its start age and the Gregorian start year.
  - If `timeKnown` is false, still compute them using 12:00.
- **Output:**
  - the four pillars `{ hour?, day, month, year }`, each with stem, branch, element and yin/yang, nạp âm, hidden stems with their thập thần, and the stem's thập thần (Day Master = "Nhật chủ");
  - the elements %, strength, missing elements;
  - the đại vận;
  - the solar date used, the lunar date (always both), the local solar time used, the place.

### A3. Places, `places.js`
- The 63 Vietnamese provinces and cities (the pre-2025 names, as written on most birth certificates), each with the longitude of its capital to 0.1°. Sort them alphabetically, with Hà Nội and TP. Hồ Chí Minh first.
- Plus "Nước ngoài / Khác", which needs a manual longitude and a UTC offset (−12…+14). In that case use that offset instead of +7, and the local mean solar time is clock time + (longitude − 15 × offset) × 4 minutes (105° is only the +7 meridian).

### A4. The quick reading text, `reading.js`
- `quickReading(result)` returns 3–5 short Vietnamese paragraphs:
  - the Day Master's nature: 10 original short texts, one per stem, written fresh (do not copy any website);
  - strength and what it means in one sentence;
  - the dominant and the missing element, with gentle suggestions (colours, directions);
  - the current đại vận pillar for today's date.
- Always end with: "Chỉ mang tính tham khảo, giải trí."

### A5. Tests: `tests/antigravity/bazi.test.mjs` (node:test). These reference values MUST pass:
1. 2000-01-01 12:00, Hà Nội, male: year Kỷ Mão (before Lập Xuân 2000), month Bính Tý, day Mậu Ngọ, hour Mậu Ngọ.
2. 1949-10-01, time unknown: day Giáp Tý.
3. 2026-11-28 23:57, Hà Nội: year Bính Ngọ, month Kỷ Hợi, day Đinh Mùi, hour Canh Tý. (Weak check: Hà Nội local mean time is already 00:00 on the 29th, so this passes under any day-change rule.)
   - 3b. The discriminating checks for the 23:00 rule, with a manual place at 105.0°E, UTC+7 (no longitude shift): 2026-11-28 22:59 gives day Bính Ngọ, hour Kỷ Hợi; 2026-11-28 23:00 gives day Đinh Mùi, hour Canh Tý; 2026-11-29 00:30 gives day Đinh Mùi, hour Canh Tý.
4. 1984-02-05 10:00, Hà Nội: year Giáp Tý; month Bính Dần. On 1984-02-03 10:00 the year is Quý Hợi and the month Ất Sửu.
5. Lunar ↔ solar:
   - lunar 1/1/2024 = solar 2024-02-10;
   - lunar 1/1/2025 = 2025-01-29;
   - lunar 1/1/2026 = 2026-02-17;
   - Tết 1985 in Vietnam: lunar 1/1/1985 = 1985-01-21 (the timezone +7 difference from China's 1985-02-20);
   - a round trip for 200 random dates from 1901 to 2099.
6. Nạp âm: Giáp Tý Hải Trung Kim; Bính Dần Lô Trung Hỏa; Canh Ngọ Lộ Bàng Thổ; Nhâm Tuất Đại Hải Thủy.
7. Thập thần with DM Mậu: Giáp = Thất Sát, Ất = Chính Quan, Canh = Thực Thần, Quý = Chính Tài.
8. The element % sums to 100 (±0.1).
9. Đại vận direction: Giáp year male → forward; Giáp year female → backward. A start age between 0 and 10.
10. Longitude correction: the same clock time 00:30 in Cà Mau (≈105.15°E) vs a manual place at 110°E gives a different hour or day when it crosses a boundary (pick a case that does).

## Part B: clicking the Secretary opens the reading

### B1. Click and zoom
- Find how the office picks characters with the pointer (raycasting / hover in `src/office/interact/props.js` and the hover `state.hovered`).
- Clicking the secretary (`__secretary`) opens the BaZi panel. Clicking other NPCs and agents must keep their current behaviour.
- Camera: fly to her using the existing focusTarget / zoom mechanism (`src/office/core/loop.js` focusTarget, `state.zoomGoal`), zooming in moderately (about 1.6× the current zoom, capped by the existing max). Keep the panel from covering her: offset the focus so she appears in the uncovered part of the screen.
- While the panel is open:
  - she stops where she is (or at her seat), faces the camera, and plays 'idle';
  - she says one line: vi "Để em xem bát tự cho anh/chị nhé ✨", en "Let me read your bazi ✨";
  - no strolls or coffee runs start.
- On close: she resumes normally, and the camera returns to where it was before.
- Also add "Xem bát tự" to her hover/name tag interaction if there is a natural place for it. Optional.

### B2. The panel: `src/components/office/BaziPanel.tsx` (static markup, mounted in app/page.tsx) + `src/office/ui/bazi-view.js` (vanilla)
- A centered modal dialog over the office, about 1080×640, max 94vw × 90vh, `role="dialog" aria-modal="true" aria-labelledby`, with a close button (×), Escape to close, a click on the backdrop to close, and focus trapped inside.
- Style: a dark starry panel (CSS radial gradients plus a few tiny dots, no images), gold accent `#D9B25F`, element colours: Mộc `#4CAF7A`, Hỏa `#E0605A`, Thổ `#C9964A`, Kim `#D7D2C4`, Thủy `#4FA3E0`. Use the existing fonts.
- Header: "✦ Bát tự · Tứ trụ" with the secretary's name "Thư ký".
- LEFT, the form:
  - Giới tính: Nam / Nữ;
  - Lịch: Dương lịch / Âm lịch toggle. When Âm lịch is on, a "Tháng nhuận" checkbox appears;
  - Ngày sinh: Ngày / Tháng / Năm number inputs (1900–2100);
  - Giờ sinh: Giờ : Phút, with a "Không rõ giờ" checkbox that disables them;
  - Nơi sinh: a select from places.js, plus the manual longitude and UTC offset fields when "Nước ngoài / Khác" is chosen;
  - a gold button "Lập bát tự".
  - Validate inline with Vietnamese messages (an impossible date, an impossible lunar date or leap month, out of range).
  - Remember the last input in localStorage (`office-bazi-last`) and prefill it next time.
- RIGHT, the illustration / result:
  - Before a submission: the four pillar cards (GIỜ · NGÀY · THÁNG · NĂM) of the current moment (Vietnam time), with a caption "Tứ trụ của thời điểm hiện tại". Draw an SVG bát quái / âm dương ring faintly behind the cards as a decoration.
  - After a submission:
    - the four pillar cards for the person, with stem and branch in element colours, a small "Nhật chủ" marker on the day stem, the nạp âm, and the thập thần of the stem above it and the hidden stems under it;
    - five horizontal element bars with %;
    - the strength badge;
    - a horizontal đại vận strip (8 small cards: age, year, pillar), the current one highlighted;
    - the quick reading text.
    - The right side scrolls if it is tall. Also show the solar and lunar dates and the local solar time used, in small text.
  - When the time is unknown, the hour card shows "?" and a note.
- Under 900px wide, the two sides stack (form on top).
- All text that comes from computation is inserted with `textContent` or `esc()`.
- No network calls. Everything is local.

### B3. The skill becomes ready
- In `src/office/people/skills.js`, bazi becomes `status: 'ready'`.
- The name tag chip shows "Coi bát tự" without "sắp có". The studio and presets badges follow.

## Constraints
- No new dependencies. Do not modify unrelated files.
- Do not change other NPCs' click behaviour, the director, or the studio except the skill status.
- Keep T5 behaviour (strolls, coffee, always present).

## Acceptance criteria (the lead engineer checks them in a real browser and against the reference values)
1. Clicking the secretary zooms in a little and opens the two-sided panel. Escape, ×, or a click on the backdrop closes it, and the camera returns.
2. Every test in A5 passes. The current-moment pillars match an independent calculation.
3. The result shows four pillars, nạp âm, hidden stems, thập thần, element %, strength, đại vận and the quick reading, in both solar and lunar input modes, and with the time unknown.
4. tsc, eslint and all tests pass. No console errors.

## Report when done
Files created, files modified, decisions, known limitations, remaining issues.
