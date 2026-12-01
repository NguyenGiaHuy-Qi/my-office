# Task T5: male/female characters, more clothes, and a Secretary ("Thư ký")

You continue in the same worktree (T1–T4 are here). The user, in Vietnamese, asked to:
- (a) split characters into two types, **Nam** (male) and **Nữ** (female);
- (b) add much more variety of clothes;
- (c) design a new character whose job is **secretary** ("thư ký").

For (c) the user sent three reference photos. Build the look from the photos' clothes, not the person:
- very long straight black hair, past the shoulder blades to about the waist, with a full fringe (bangs) and face-framing side locks;
- an off-white blouse with small black polka dots:
  - short puff sleeves;
  - a round black Peter Pan collar edged with a thin white lace trim, and a small black bow at the front;
  - a slightly flared peplum hem at the waist;
- a black A-line mini skirt (mid-thigh);
- white ruffled ankle socks;
- black glossy Mary Jane shoes with a strap and a low block heel;
- a small black crescent (half-moon) shoulder bag on a thin strap;
- a pink phone in her hand.

## Context (read first; T4 explained the rig)
- `src/office/people/chibi-rig.js`, `makeChibi(cfg, scale)`:
  - `DIMS[look]` holds the body dimensions; outfits are sized from `D` (`D.torso`, `H`, `tr`, `rxAt`, `D.hipX`, `D.legR`, …).
  - `HAIR` holds the styles; the outfit branches follow the `const outfit = …` line; the legs come from `leg(sx)`.
  - The face sits around the "lashM / browM / iris" block. The hair is the `hairShell` plus per-style extras.
  - The props are held via `hold('phone')`, and there is an existing 'phone' anim.
  - `applyChibiPose` already pivots `P.aodaiFront` / `P.aodaiBack` with the hip angles. Reuse that technique for skirts.
- `src/office/people/wardrobe.js`: `cleanCfg` whitelist and validation.
- `src/office/ui/studio-view.js`, `chibi-preview.js`, `StudioDrawer.tsx`: the T4 studio.
- `src/office/people/staff.js`:
  - receptionist, courier and cleaner NPCs built on `Staff`;
  - `staffKit()` gives `{ Staff, arrive, depart, say }`.
- `src/office/people/hr.js`: a second NPC module that uses `staffKit()`. Copy its working-hours pattern and its registration in `src/office/main.js`.
- `src/office/people/director.js`:
  - the director sits at `DIR_HOME = { x:-5.4, z:-6.75, node:'DRs' }` in the corner office (company floor, `PRO` only);
  - the place chip is `director` at `[-5.4, 2.7, -6.2]`.
- `src/shared/workdays.js` `isWorkday`; `officeNow()`, `replay`, `PRO`, `rand` in `src/office/core/env.js`.
- i18n `people.staff.*` in `src/i18n/locales/{vi,en}/people.js`.

## Deliverables

### 1. Body type: `cfg.gender` = `'male' | 'female'` (chibi-rig.js)
- When `cfg.gender` is absent, the rig must be EXACTLY today's rig. Existing agents keep their looks.
- `'male'`:
  - shoulders about 6% wider (`shX` and the upper torso profile points);
  - a slightly straighter waist;
  - brows about 15% thicker.
- `'female'`:
  - shoulders about 7% narrower;
  - the waist point of the torso profile about 8% narrower, the hip point about 4% wider;
  - eyelashes:
    - pixar look: the existing lash arc thicker, plus 2–3 small upturned lash flicks at the outer corner;
    - toy look: one small dark flick at the outer corner of each eye;
  - lips a little pinker (`#C75B6A`-ish).
- Implement this as a derived copy of `D` (a `bodyDims(D, gender)` helper), so every outfit adapts through `D`. Never mutate the shared `DIMS`.

### 2. More hair (HAIR + extras)
- `long`: the secretary's hair.
  - Straight, with a full fringe to the brows and face-framing side locks to the chin.
  - The back is one long smooth sheet hanging behind the shoulders to about the waist (spine height ≈ `D.hipY + 0.1` above the ground in pixar).
  - It must stay OUTSIDE the torso and the bag strap at rest, walking and sitting. Hang it from the head and give it a slight backward offset that grows with length.
- `wavy`: long, to the shoulder blades, with soft waves (a few sweeps with a sinusoidal offset). Female.
- `sidepart`: a short side part with volume on top. Male.
- `buzz`: a very short crop that follows the skull. Male.
- Update `HAIR_STYLES`, and keep the old styles unchanged.

### 3. More clothes
New top outfits (all must work in both looks and both genders):
- `blouse` (female, the secretary's):
  - puff short sleeves: a squashed sphere at each shoulder, with the forearm in skin like polo;
  - a round Peter Pan collar: two flat rounded flaps in `cfg.collar || '#1E1E22'`, with a thin white lace edge (a scalloped torus or small beads);
  - a small bow at the collar front;
  - a short flared peplum ruffle at the waist;
  - by default the pattern is `dots` (see §4) when `cfg.pattern` is not given.
- `dress` (female, "Váy liền"):
  - a fitted bodice with short cap sleeves and a thin belt at the waist;
  - an A-line skirt to the knee in the shirt colour;
  - it replaces the bottom, so the legs below the hem are skin.
- `office` (female, "Vest công sở"):
  - a fitted blazer with lapels over a light blouse;
  - the default bottom is `pencil`.
- `tshirt` (unisex, "Áo thun"): crew neck, short sleeves.
- `sweater` (unisex, "Áo len"): a knit crew-neck with ribbed hem and cuffs, and a white shirt collar peeking out.
- `denim` (unisex, "Áo khoác jean"):
  - a denim jacket in `#5B7FA6` by default;
  - the shirt colour is the tee underneath;
  - chest pockets, a collar, and a button line.
- `cardigan` (unisex, "Cardigan"): an open knit cardigan with buttons over a tee in the shirt colour, `cfg.trim` for the knit (default `#D8C7A8`).

Keep `OUTFITS` with every outfit. Add:

```js
export const OUTFITS_BY_GENDER = {
  male:   ['shirt','hoodie','suit','polo','bomber','tshirt','sweater','denim','cardigan','aodai','apron'],
  female: ['blouse','dress','office','shirt','hoodie','polo','tshirt','sweater','denim','cardigan','aodai','bomber','apron'],
};
```

Also add `HAIR_BY_GENDER` the same way:
- male: plain, spiky, curly, sidepart, buzz, bun;
- female: long, wavy, bob, ponytail, bun, curly, plain.

Bottoms: a new key `cfg.bottom` (colour = `cfg.pants`):
- `pants`: the default, today's legs exactly.
- `shorts`: to just above the knee; skin below.
- `skirt`:
  - an A-line mini to mid-thigh, black by default for the blouse;
  - skin below;
  - female.
- `pleated`: a pleated skirt to just below the knee (a lathe with a radial sine on the radius for pleats). Female.
- `pencil`: a straight knee-length skirt. Female.

Skirts must never let the legs poke through:
- Build each skirt as a FRONT half and a BACK half hinged at the waist.
- Pivot them in `applyChibiPose` with the hip angles, like `P.aodaiFront` / `P.aodaiBack`: the front follows the more forward thigh, the back the more backward one.
- When SITTING (thighs forward), the front half must swing up along the thighs and the back half must stay behind the seat.
- Check `walk`, `idle`, `type` (seated), `read` and `coffee`.

Socks, `cfg.socks`: `none` (default), `ankle`, `ruffle` (white, with a ruffled cuff: a wavy torus), `knee`. Visible only where the leg is bare.

Shoes, `cfg.shoe`:
- `sneaker`: the default, today's shoe exactly.
- `maryjane`: glossy (low roughness, slight clearcoat), a rounded toe, a strap over the instep, a low block heel.
- `loafer`.
- `heels`: a pointed toe and a thin heel, the foot slightly raised.
- The colour is still `cfg.shoes`.

Bag, `cfg.handbag` (a new key; do NOT reuse `bag`, which workers.js already uses for the backpack):
- `none` (default).
- `crescent`: a small half-moon bag at the left hip, on a thin strap over the right shoulder, in `cfg.handbagColor || '#151517'`.
- `tote`: a tote held on the left forearm.
- The strap must follow the spine; the bag must not pass through the arm or the skirt when walking.

Phone colour: the existing held phone uses `cfg.phone` (hex) for its case when given.

### 4. Fabric pattern for tops: `cfg.pattern` = `none | dots | stripes | check`, with `cfg.patternColor`
- Build one small repeating `CanvasTexture` per (pattern, base colour, pattern colour) and cache it in a Map. Use `RepeatWrapping` and an sRGB colour space.
- Apply it as `map` on the top fabric material, with a repeat that looks right on the torso lathe and the sleeves. The dots should be small, like the photo's.
- Never apply it to skin, collar, trims, pants or the skirt.
- Guard against a missing 2D context (the node tests stub `document`): fall back to a plain colour.
- Dispose the textures? They are cached and shared, so do NOT dispose them in `disposeChibi`. Make sure `disposeChibi` skips `map`s marked `userData.shared`, if it disposes maps at all; check it.

### 5. Wardrobe (wardrobe.js)
- `cleanCfg` accepts:
  - `gender` (male | female);
  - `bottom` (pants | shorts | skirt | pleated | pencil);
  - `socks`, `shoe`, `handbag`, `pattern` (listed values only);
  - colours `collar`, `handbagColor`, `patternColor`, `phone` (the `#RRGGBB` rule).
- The outfit and style lists come from the rig exports (all of `OUTFITS`, `HAIR_STYLES`).
- `BUILTIN_LOOKS` (exported): `[{ id: 'secretary', name: 'Thư ký', cfg: SECRETARY_LOOK }]`. The constant is:

  ```js
  export const SECRETARY_LOOK = {
    gender:'female', style:'long', hair:'#141216', skin:'#F7CBAA', iris:'#3A2E28', acc:null,
    outfit:'blouse', shirt:'#F7F4EE', pattern:'dots', patternColor:'#1E1E22', collar:'#1E1E22',
    bottom:'skirt', pants:'#1B1B1F', socks:'ruffle', shoe:'maryjane', shoes:'#121214',
    handbag:'crescent', handbagColor:'#151517', phone:'#F4A6C6',
  };
  ```

  It is not stored and cannot be deleted. It must pass `cleanCfg` unchanged (test it).
- `WARDROBE_KEYS` in workers.js must include the new keys so assigned presets carry them.

### 6. Studio (studio-view.js, StudioDrawer.tsx, drawers.css)
- At the top of the Design tab, a segmented **Nam | Nữ** control sets `cfg.gender`.
  - Switching loads that gender's starter look:
    - Nam: shirt, pants, sneaker, plain;
    - Nữ: blouse with dots, skirt, ruffle socks, maryjane, long hair.
  - The outfit and hair buttons show only that gender's lists (`OUTFITS_BY_GENDER`, `HAIR_BY_GENDER`).
- New groups:
  - Họa tiết: Trơn, Chấm bi, Kẻ sọc, Caro, plus a pattern colour;
  - Phần dưới: Quần dài, Quần short, plus for Nữ Chân váy ngắn, Chân váy xếp ly, Chân váy bút chì. Hidden for `dress`, which has its own skirt;
  - Tất: Không, Cổ ngắn, Bèo, Cao cổ;
  - Giày: Sneaker, Búp bê, Loafer, Cao gót;
  - Túi: Không, Túi bán nguyệt, Túi tote, plus a colour;
  - Màu cổ áo, only for blouse.
- Vietnamese labels for the new outfits: Áo blouse, Váy liền, Vest công sở, Áo thun, Áo len, Áo khoác jean, Cardigan. New hair: Dài mái thưa, Dài gợn sóng, Rẽ ngôi, Cắt sát.
- The pose select gains "Xem điện thoại" (phone) and "Ngồi gõ phím" (type, seated), so the sitting skirt can be checked.
- Gallery tab: three sections:
  - "Nam": every male outfit;
  - "Nữ": every female outfit;
  - "Nhân vật": the built-in Thư ký look, labelled "Thư ký".
  Clicking any card loads it into Design. Keep generating one snapshot per frame.
- Mẫu đã lưu: list `BUILTIN_LOOKS` first with a "Có sẵn" badge, no Delete. They can still be loaded, used for me, and assigned.
- Keep the existing layout. Escape all inserted text.

### 7. The Secretary NPC: `src/office/people/secretary.js` (new), registered in `src/office/main.js` like hr.js
- Name: i18n `people.staff.secretary` (vi 'Thư ký', en 'Secretary'). Look: `{ name, ...SECRETARY_LOOK }`.
- Company floor only (`PRO`), like the receptionist and HR.
- Working days only (`isWorkday`), 7:50–17:45 office time, not in replay. She arrives and leaves by the lift with `arrive` / `depart` from `staffKit()`. If the page loads during her hours, she is already seated (the `seen` pattern).
- Her workstation: a small desk with a chair, a monitor and a phone, built from `../scene/blocks.js` like the other furniture.
  - Place it OUTSIDE the director's corner office, near its door, facing the aisle.
  - The spot must be free floor: not through walls, desks, plants or the walking routes.
  - Read the PRO floor layout (`src/office/world/pro/*`, `navigation.js` NODES) to choose it.
  - Reach it from a nearby navigation node with a `via` list, like the receptionist's DESK.
  - Document the chosen coordinates and why in a comment.
- At her desk, every 6–12 s she picks one of: type (most often), read, or phone (the existing 'phone' anim with her pink phone).
- Every 8–15 minutes of office time, if the director is at home (`director.station === 'home'` and not on a job), she walks to him with a mug ('coffee' pose, mug visible), hands it over (a short pause facing him), says one line from `people.staff.secretaryLines` (vi/en, 3–4 short polite lines, e.g. 'Cà phê của sếp đây ạ!'), and walks back.
- When someone comes to the director's desk to report, she may greet them with one line from `people.staff.secretaryGreet` (vi/en). Optional; only if it is simple and safe.
- She must not block other people's paths, and must not break the fire drill or the director logic. Do not change director.js behaviour.
- Give the receptionist, HR and cleaner `gender: 'female'`, and the director and courier `gender: 'male'`. Change nothing else about them.

### 8. Tests: extend `tests/antigravity/character-studio.test.mjs` (node:test). Every old test must still pass.
1. makeChibi builds every outfit in OUTFITS × both looks × gender (none, male, female) × bottom (pants, skirt, pleated, pencil, shorts) without throwing. disposeChibi then works. Extend the canvas stub with the methods your pattern code uses, or rely on the guard.
2. Without `gender`, the mesh count and the torso profile of a rig equal a rig built from the same cfg before this task. Compare against hard-coded expected numbers that you record now from the T4 code, for two names of each seed parity.
3. `cleanCfg(SECRETARY_LOOK)` deep-equals `SECRETARY_LOOK`. Bad values for each new key are dropped.
4. `OUTFITS_BY_GENDER` and `HAIR_BY_GENDER` contain only known ids.
5. A skirt rig has `P.skirtFront` and `P.skirtBack` (or your names). After `applyChibiPose` with a seated pose for enough steps, the front half's rotation is clearly raised (rotation.x beyond 0.6 rad in magnitude).

## Constraints
- No new dependencies. No changes to unrelated files, the server, or other drawers.
- Existing outfits, hair, poses and the default look of existing agents stay unchanged when the new keys are absent.
- Performance: share geometries or materials where it is easy; pattern textures are cached; one preview rig at a time.
- Escape every inserted string.

## Acceptance criteria (the lead engineer checks them in a real browser)
1. The studio has Nam/Nữ; each shows its own outfit and hair lists. Every new item renders in both looks with no clipping at rest, walking and seated.
2. The built-in Thư ký look matches the photo description above: long straight black hair with bangs, polka-dot puff-sleeve blouse with a black lace-edged Peter Pan collar, black mini skirt, white ruffle socks, black Mary Janes, black crescent bag, pink phone.
3. On the company floor during working hours, the Secretary sits at her own desk outside the director's office. She idles and brings the director coffee. Nothing else in the office changes behaviour.
4. tsc, eslint and all tests pass. No console errors opening the studio or running the office.

## Report when done
Files created, files modified, decisions (the desk coordinates and why), known limitations, remaining issues.
