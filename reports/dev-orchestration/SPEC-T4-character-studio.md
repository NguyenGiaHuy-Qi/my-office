# Task T4: Character Studio ("Xưởng nhân vật") and four new outfits

You continue in the same worktree (T1–T3 are here). The user, in Vietnamese, asked for:
- a Character Studio inside My Office, to see every outfit and design more;
- more outfits.

The lead engineer chose four new outfits: **áo dài**, **polo**, **bomber jacket**, **apron**.

## Context (read first)
- `src/office/people/chibi-rig.js`: `makeChibi(cfg, scale)` builds a character procedurally with Three.js (no model files).
  - Two looks, `toy` and `pixar`, with different proportions in `DIMS`.
  - cfg keys: `look, name, shirt, pants, shoes, hair, style, acc, outfit, tie, skin, iris`.
  - The outfit branch is at the `const outfit = cfg.outfit || (seed % 2 ? 'hoodie' : 'shirt')` line. Existing outfits: `hoodie`, `suit`, and the default shirt.
  - `HAIR` holds the styles (bob, plain, spiky, ponytail, bun, curly). Accessories (`cfg.acc`): headphones, glasses, beanie, cap.
  - `chibiPose(P, anim, ph, o)` + `applyChibiPose(P, p, dt)` animate a rig (anims include 'walk', 'coffee', 'hand', 'read'; unknown names give the idle stance).
  - `disposeChibi(P)` frees GPU memory.
- `src/office/ui/portraits.js`: the proven way to draw a chibi with the office's own renderer. Uses `renderer` and `envDay` from `../scene/renderer.js`, an HDR render target, `OutputPass` tone mapping, `readRenderTargetPixels`, then a 2D canvas.
- `src/office/people/workers.js`:
  - `lookOf(s)` derives each agent's look from a hash of `s.name` (project name);
  - `Worker.rebuild()` rebuilds a worker's rig from `this.cfg`;
  - `workers` (Map) is exported.
- `src/office/interact/first-person.js`: builds the user's own avatar (`makeChibi({ name: 'Bạn', ... outfit: 'hoodie' ...})`).
- T3 patterns:
  - the "Khác" menu in `TopBar.tsx` (`#pop-more`, `.tb-menu-item`, i18n `ui.topBar.menu.*`);
  - `src/office/ui/drawer-switch.js` `PAIRS`;
  - drawers follow `DevDrawer.tsx` + `dev-view.js` (static TSX markup, vanilla JS view, `esc()` for any inserted text, `.agy-*` / `.tools-*` CSS classes).

## Deliverables

### 1. Four new outfits in `makeChibi` (chibi-rig.js)
Add branches for `outfit === 'polo' | 'aodai' | 'bomber' | 'apron'`, built from the same primitives as the existing outfits (LatheGeometry, RoundedBoxGeometry, TorusGeometry, ShapeGeometry, capsules) and sized from `D` (`H`, `tr`, `R`, `D.torso`), so they fit BOTH looks.
- **polo**:
  - a flat knit collar (two soft flaps and a band) in a slightly darker shade of the shirt colour, a short placket with 2 buttons, a hem band;
  - short sleeves: the forearm segments use the skin material, and a sleeve cuff band sits just above the elbow.
- **aodai** (Vietnamese áo dài):
  - a stand-up mandarin collar;
  - a curved diagonal closure from the collar to the right underarm, with 3 small buttons;
  - long front and back panels from the waist down to below the knee, split at the sides. The panels hang from the spine/hips and must not clip through the legs when walking; make them slightly flared and thin.
  - Default pants colour when `cfg.pants` is not given: `#F4F1EA`.
  - Panel colour = shirt colour, with a subtle lighter trim on the collar and closure.
- **bomber**:
  - a jacket shell over the torso (the torso profile slightly wider, as `wearOuter` does);
  - ribbed collar, hem and cuff bands in `cfg.trim || '#2B2F36'`;
  - a front zipper line, and a small sleeve pocket on the left upper arm.
- **apron**:
  - the default shirt under it;
  - a bib apron in `cfg.apron || '#C9A27E'`: a bib on the chest, a neck strap, a skirt to mid-thigh, waist ties at the back, a front pocket.
- Keep the existing outfits and the default choice (`seed % 2 ? 'hoodie' : 'shirt'`) EXACTLY as they are, so current agents keep their looks.
- Export constants:
  - `OUTFITS = ['hoodie','shirt','suit','polo','aodai','bomber','apron']`
  - `HAIR_STYLES` (= `Object.keys(HAIR)`)
  - `ACCESSORIES = ['headphones','glasses','beanie','cap']`
  - `SKIN_TONES` (= SKINS) and `IRIS_COLORS` (= IRIS).
- New meshes must be disposed by the existing `disposeChibi` (it traverses the rig, so meshes added to the rig are covered; check it).

### 2. `src/office/people/wardrobe.js` (new): presets and assignments, no DOM
- Storage key `office-wardrobe` in localStorage: `{ version:1, presets:[{id, name, cfg}], assign:{ [projectName]: presetId }, me: presetId|null }`.
- Pure helpers (exported, unit-tested): `emptyStore()`, `parseStore(text)` (invalid gives empty), `savePreset(store, {name, cfg})` (returns a new store; id = 'p' + timestamp/random; name ≤ 40 chars; at most 50 presets), `deletePreset(store, id)` (also removes its assignments and `me`), `assign(store, name, presetId|null)`, `setMe(store, presetId|null)`, `presetFor(store, projectName)`, `mePreset(store)`.
- `cleanCfg(cfg)` keeps only allowed keys (look excluded) with valid values:
  - `outfit` in OUTFITS, `style` in HAIR_STYLES, `acc` in ACCESSORIES or null, `skin` / `iris` in their lists;
  - colours `shirt, pants, shoes, hair, tie, trim, apron` must match `/^#[0-9a-fA-F]{6}$/`.
- `load()` / `save(store)` wrap localStorage with try/catch. `save` dispatches `window.dispatchEvent(new CustomEvent('office:wardrobe'))`.

### 3. Apply presets to the office
- `workers.js`, `lookOf(s)`: when a preset is assigned to `s.name`, merge `cleanCfg(preset.cfg)` over the hashed look. The hashed look stays the fallback.
- On the `office:wardrobe` event, for every worker in `workers` whose `cfg.name` has an assignment (or just lost one), recompute `cfg` = `{ name, ...lookOf(session) }` and call `rebuild()`. Keep the worker's other cfg fields.
- `first-person.js`: when `mePreset` exists, use its cfg for the user's avatar (keep 'Bạn' as name). Otherwise keep today's hoodie.

### 4. Character Studio drawer
- `src/components/office/StudioDrawer.tsx`: `<aside className="drawer drawer--wide drawer--workbench drawer--studio" id="dr-studio" hidden aria-label="Xưởng nhân vật">`. It has a header (title, `#studio-status`, close button `data-close`) and tabs `#studio-tabs`:
  - `design`: preview + controls
  - `gallery`: all outfits
  - `presets`: saved looks and assignments
- Register:
  - `app/page.tsx` (mount);
  - a menu item `#btn-studio` in `#pop-more` (icon `smile`, i18n `ui.topBar.menu.studio.name` vi 'Xưởng nhân vật' / en 'Character studio', desc vi 'Xem, phối và thiết kế trang phục cho nhân vật' / en 'Preview, mix and design character outfits');
  - `PAIRS['btn-studio'] = 'dr-studio'` in drawer-switch.js, counted as a menu drawer for `#btn-more`;
  - `src/office/main.js` (the new view module).
- `src/office/ui/chibi-preview.js` (new): `createPreview({ width, height })` returns `{ canvas, setCfg(cfg), render(rotY, t, anim), snapshot(cfg, rotY) -> HTMLCanvasElement, dispose() }`.
  - Draw like portraits.js (shared renderer, render target, OutputPass, read pixels, 2D canvas). Create the render targets once per preview and reuse them; dispose them in dispose().
  - `setCfg` disposes the previous rig.
  - Apply `chibiPose` + `applyChibiPose` for the chosen anim each frame.
  - Never touch the main scene. Always restore the renderer's render target and clear colour in `finally`.
- `src/office/ui/studio-view.js` (new):
  - **Design tab:**
    - The preview canvas (about 360x420). It turns when dragged with the pointer and auto-rotates when not dragged; a pause toggle stops the rotation.
    - A pose select: Đứng (idle), Đi bộ (walk), Vẫy tay (hand), Cầm cà phê (coffee).
    - A look toggle: toy / pixar.
    - Outfit buttons for all 7, with Vietnamese labels: Hoodie, Sơ mi, Vest, Polo, Áo dài, Bomber, Tạp dề.
    - Hair style buttons; hair colour swatches (the 8 HAIRS colours of workers.js) plus a colour input.
    - Accessory buttons: Không, Tai nghe, Kính, Mũ len, Mũ lưỡi trai.
    - Colour inputs for áo, quần, giày.
    - Skin and iris swatches.
    - Tie colour (only for Vest), apron colour (only for Tạp dề), trim colour (only for Bomber).
    - A "Ngẫu nhiên" (random) button and a "Lưu thành mẫu" (save preset, asks for a name with prompt()) button.
  - **Gallery tab:** a grid of all 7 outfits as snapshots in the current look, each with its label. Generate them one per animation frame so the UI does not freeze. Clicking one loads that outfit into Design.
  - **Presets tab:**
    - a list of saved presets with a small snapshot, name, Edit (load into Design), Delete (confirm());
    - "Dùng cho tôi" (set as the user's avatar, `setMe`);
    - assigning a preset to a project, from a select of the names of current `sessions`/`workers`, plus "Bỏ gán".
    - Show which projects each preset is assigned to.
  - The render loop runs only while the drawer is open, the Design tab is visible and the page is visible; cancel the requestAnimationFrame on close.
  - Dispose the preview when the drawer closes.
- CSS in `src/styles/drawers.css` under `/* Character studio */`: a two-column Design layout (preview left, controls right) that stacks under 900px, compact swatches, and a gallery grid of about 140px cards. Use existing tokens and classes.

### 5. Tests: `tests/antigravity/character-studio.test.mjs` (node:test)
1. wardrobe: save → assign → presetFor returns it. deletePreset removes it, its assignments and `me`. Presets are limited to 50.
2. cleanCfg drops unknown keys, bad colours (`'red'`, `'#12345'`, `'javascript:'`), unknown outfits and styles, and keeps valid ones.
3. parseStore of invalid JSON or the wrong shape gives emptyStore.
4. makeChibi builds every outfit in OUTFITS for both looks without throwing, and adds meshes. Stub a minimal `globalThis.document` whose `createElement('canvas')` returns `{width,height,getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){},fillStyle:''})}` before importing chibi-rig. Then disposeChibi runs without throwing.
5. The default outfit for a rig without `cfg.outfit` is unchanged (hoodie for odd seeds, shirt for even). Assert it on two names whose seeds have different parity, by checking the presence of a distinctive mesh count or another reliable marker you choose. Document the marker.

## Constraints
- No new dependencies. Escape every inserted string (`esc()`), including preset names and project names.
- Do not change existing outfits, hair, accessories, pose code, or the default look of existing agents.
- Do not modify unrelated files.
- Do not touch the main 3D scene from the studio; the preview uses its own scene and render targets.
- Performance: one preview rig at a time; snapshots reuse the preview's render targets.

## Acceptance criteria
1. "Xưởng nhân vật" in the Khác menu opens the drawer (only one drawer at a time).
2. Every option changes the preview immediately. All 7 outfits render correctly in both looks: no clipping through the body or legs, and walking works with the áo dài panels.
3. Presets can be saved, edited, deleted, assigned to a project (that agent changes look live in the office) and set as the user's avatar. They survive a reload (localStorage).
4. The gallery shows all 7 outfits.
5. tsc, eslint and all tests pass. No console errors when opening, using and closing the studio repeatedly.

## Report when done
Files created, files modified, decisions, known limitations, remaining issues.
