# Task T3: compact top bar, one panel at a time, folder picker

You continue in the same worktree (T1 and T2 are already here). The user reported, in Vietnamese:
- (a) the top bar overflows;
- (b) the "Project folder" field needs an icon to pick a folder;
- (c) clicking the top-bar buttons "sometimes breaks";
- (d) only the main functions should be shown, with the rest grouped into one menu.

## Verified root causes (do not re-derive)
1. Inverted button state. In `src/office/ui/control-view.js`, `orchestration-view.js`, `autonomous-view.js`, `reliability-view.js` and `tools-view.js` the toggle does `drawer.hidden = !isHidden; btn.setAttribute('aria-pressed', String(!isHidden));`. The button reads "pressed" while its drawer is closed, and the reverse.
2. Panels pile up. Opening a drawer never closes the others. Clicking through the bar left 7 drawers open at once: `dr-control, dr-orchestration, dr-autonomous, dr-reliability, dr-antigravity, dr-dev, dr-tools`.
3. Missing icons. `TopBar.tsx` uses `data-icon="git"`, `"activity"` and `"wrench"`, which do not exist in `src/office/ui/icons.js`.
4. Wrong placeholder. The folder inputs show `D:\\path\\to\\repo` (double backslashes) because the JSX attribute string escapes them.

## Deliverables

### 1. Root-cause fixes in the five view modules
In each toggle, set `aria-pressed` from the drawer's new state: `String(!drawer.hidden)` after the change. Close paths keep `'false'`. Change nothing else in those files.

### 2. `src/office/ui/drawer-switch.js` (new), registered in `src/office/main.js` (MODULES and LIST, like `uiDevView`)
- `PAIRS = { 'btn-control':'dr-control', 'btn-orch-workspace':'dr-orchestration', 'btn-autonomous-workspace':'dr-autonomous', 'btn-reliability-workspace':'dr-reliability', 'btn-antigravity':'dr-antigravity', 'btn-dev':'dr-dev', 'btn-tools':'dr-tools' }`.
- `setup()`: a `MutationObserver` on each drawer's `hidden` attribute.
  - When a drawer becomes visible, close every other visible drawer in PAIRS. Click its `[data-close]` button so its own module stops its timers; fall back to `hidden = true` if it has none.
  - Whenever any drawer's `hidden` changes, set every PAIRS button's `aria-pressed` to `String(!drawer.hidden)`.
  - Also set `aria-pressed` on `#btn-more` (below) to "true" when any drawer whose button sits in the menu is open.
- Skip missing elements. No polling.
- Export a pure helper `nextState(openIds, openedId)` returning the ids to close. Unit-test it (below).

### 3. Compact top bar (`src/components/office/TopBar.tsx`)
- Keep visible: `#btn-plan` pop, `#btn-mac`, `#btn-chat`, `#btn-dev` (label `t('ui.topBar.dev')`), the Settings pop (`#btn-look`), `#btn-phone-top`, `#btn-night`.
- Add one menu button before Settings:
  `<div className="pop-wrap"><button id="btn-more" className="tb-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="pop-more" aria-pressed="false" title={t('ui.topBar.moreTitle')}><span data-icon="menu"></span><span className="lbl">{t('ui.topBar.more')}</span></button><div className="pop pop-more" id="pop-more" role="menu" hidden>…</div></div>`.
- Move these existing buttons INTO `#pop-more`, keeping their exact ids so their modules still work: `btn-antigravity, btn-control, btn-orch-workspace, btn-autonomous-workspace, btn-reliability-workspace, btn-tools, btn-replay`.
  - Each becomes `<button id="…" className="tb-menu-item" role="menuitem" type="button" aria-pressed="false"><span data-icon="…"></span><span className="tm-text"><b>{name}</b><small>{desc}</small></span></button>`.
  - name and desc come from `t('ui.topBar.menu.<key>.name')` and `t('ui.topBar.menu.<key>.desc')`.
- Icons (all must exist after this task): antigravity `rocket`, control `terminal`, orchestration `users`, autonomous `shield`, reliability `chart`, tools `plug`, replay `rewind`, dev `sparkle`, more `menu`. Add `folder` to icons.js (24px stroke, same style as `file`) for §4.
- `src/office/ui/top-menu.js` (new, registered in main.js), menu behaviour:
  - toggle on `#btn-more` click (`stopPropagation`, like settings.js does for `#btn-look`);
  - close on a click outside `#pop-more, #btn-more`, on Escape (then focus returns to `#btn-more`), and after a click on any `.tb-menu-item`. Close in a listener on `#pop-more` without `stopPropagation`, so the item's own handler still runs;
  - ArrowDown/ArrowUp move focus between items, and opening focuses the first item;
  - keep `aria-expanded` in sync.
- i18n, in both `src/i18n/locales/vi/ui.js` and `src/i18n/locales/en/ui.js`, inside `topBar`:
  - `dev`: vi 'Phát triển', en 'Development'
  - `more`: vi 'Công cụ', en 'Tools'
  - `moreTitle`: vi 'Các bảng điều khiển khác', en 'More panels'
  - `menu`:
    - `antigravity`: vi name 'Antigravity', desc 'Trạng thái CLI/App, phiên làm việc, quyền ACP, chạy 1 tác vụ'; en desc 'CLI/App status, sessions, ACP permissions, run one task'
    - `control`: vi name 'Điều khiển agent', desc 'Bắt đầu, dừng, huỷ lượt chạy của Claude/Codex/Antigravity'; en name 'Agent control', desc 'Start, stop and cancel Claude/Codex/Antigravity runs'
    - `orchestration`: vi name 'Điều phối nhiều agent', desc 'Chia việc lớn thành các bước phụ thuộc giữa nhiều agent'; en name 'Multi-agent orchestration', desc 'Split a large job into dependent steps across agents'
    - `autonomous`: vi name 'Tự vận hành', desc 'Mức tự chủ, duyệt thủ công, ngân sách, nút dừng khẩn cấp'; en name 'Autonomous operations', desc 'Autonomy levels, approvals, budgets, emergency stop'
    - `reliability`: vi name 'Độ ổn định', desc 'Sức khoẻ hệ thống, sự cố và chỉ số tin cậy'; en name 'Reliability', desc 'System health, incidents and reliability metrics'
    - `tools`: vi name 'Công cụ AI', desc 'Tìm và phân phối công cụ/skill cho các agent'; en name 'AI tools', desc 'Discover and distribute tools and skills to agents'
    - `replay`: vi name 'Xem lại', desc 'Phát lại hoạt động trong ngày'; en name 'Replay', desc 'Replay the day's activity'
  - Keep every existing key.
- CSS, in `src/styles/drawers.css` under `/* Top bar menu */`:
  - `.pop-more` uses the existing `.pop` look, about 320px wide, right-aligned under its button, scrolls if taller than the viewport;
  - `.tb-menu-item` is a full-width row with icon + two-line text, a hover/focus background, and an `[aria-pressed="true"]` accent;
  - `.tb-actions` must never overflow: `flex-wrap: nowrap; min-width: 0`. Under 1180px wide, hide the `.lbl` of `#btn-chat, #btn-dev, #btn-look, #btn-more` (icons stay, with `title`).

### 4. Folder picker
- `server/antigravity/folder-picker.mjs` (new): `export async function pickFolder({ initial = '', platform = process.platform, run = execFile-based runner, timeoutMs = 300000 } = {})` returns `{ path: string|null, cancelled: boolean, isGitRepo: boolean }`.
  - Windows: `powershell.exe -NoProfile -NonInteractive -STA -Command <CONSTANT script>`. The script:
    - sets `[Console]::OutputEncoding=[Text.Encoding]::UTF8`;
    - creates a `System.Windows.Forms.FolderBrowserDialog` with `ShowNewFolderButton=$true`, `Description='My Office: chọn thư mục dự án'`, `SelectedPath=$env:MYOFFICE_PICK_INITIAL`;
    - shows it with a TopMost owner `Form` so it appears in front;
    - writes the selected path, or nothing on cancel.
    The initial folder is passed ONLY through the `MYOFFICE_PICK_INITIAL` env var, never interpolated into the script.
  - macOS: `osascript -e 'POSIX path of (choose folder with prompt "My Office")'` (cancel exits non-zero, which means cancelled).
  - Linux: `zenity --file-selection --directory` if present, else throw `code:'unsupported'`.
  - Trim the output. Empty means `{path:null, cancelled:true}`. `isGitRepo` = `fs.existsSync(path.join(p,'.git'))`.
  - Allow only one dialog at a time. A second concurrent call throws `code:'busy'`.
- Route in `server/antigravity/api.mjs`: `POST /api/antigravity/pick-folder {initial?}` returns `{ok, path, cancelled, isGitRepo}`. Accept an injected `pickFolder` option, defaulting to the real one. The existing loopback/token/same-origin/JSON checks apply. Add `unsupported: 501` to CODE_STATUS (`busy` is already 409).
- UI: next to every project-folder input, add a button `<button type="button" className="tb-btn dev-pick" data-pick-for="<input name/id>" aria-label="Chọn thư mục" title="Chọn thư mục"><span data-icon="folder"></span></button>`, placed inside a flex row with the input. The inputs are:
  - the Development New task form (`DevDrawer.tsx`, input `dir`);
  - the Antigravity Run task form and the Pipelines form (`AntigravityDrawer.tsx`, input `dir`).
  - A shared click handler in `src/office/ui/folder-pick.js` (new, registered in main.js), delegated on `document` for `[data-pick-for]`:
    - disables the button while waiting;
    - POSTs `/api/antigravity/pick-folder` with the input's current value as `initial` (TOKEN as in the other views);
    - on success sets the input value and dispatches 'input'/'change';
    - shows `toast('Thư mục này chưa phải git repository — tác vụ cần một git repo')` when `isGitRepo` is false;
    - on error shows `toast(error)`; on cancel does nothing.
- Placeholders: use `placeholder={'D:\\path\\to\\repo'}` so it renders `D:\path\to\repo`.

### 5. Tests: `tests/antigravity/topbar-folder.test.mjs` (node:test, no network, no real dialog)
1. `pickFolder` on win32 with a fake `run` that returns `'C:\\proj\n'`: the result is `{path:'C:\\proj', cancelled:false}`. The fake receives `-STA`, the script contains no initial path text, and `env.MYOFFICE_PICK_INITIAL` equals the initial argument.
2. Empty output gives `{path:null, cancelled:true}`.
3. A concurrent second call throws `busy`.
4. Linux without zenity throws `unsupported`.
5. `isGitRepo` is true for a temp dir with a `.git` folder and false without.
6. The API route returns 200 with the fake picker's path; `unsupported` maps to 501.
7. `nextState(['dr-control','dr-dev'], 'dr-dev')` returns `['dr-control']`; `nextState([], 'dr-dev')` returns `[]`.

## Constraints
- Keep every existing element id. View modules bind by id, and moving buttons into the menu must not break them.
- No new dependencies. Escape any server text inserted as HTML. Do not touch unrelated files, the group chat, or other locales' keys.
- No shell command built from user input; only constant scripts plus env vars.
- Existing tests in `tests/antigravity/` must still pass.

## Acceptance criteria
1. The top bar shows only: plan/Mac pills, Nhóm chat, Phát triển, Công cụ (menu), Cài đặt, phone, night. It does not overflow at 1280px or 1024px.
2. Every former button is reachable in the menu with a name and a one-line description; clicking one opens its drawer and closes the menu.
3. Only one drawer is open at a time, and every button's `aria-pressed` matches its drawer after any click sequence, including rapid clicks.
4. No missing icons.
5. The folder button opens the native dialog, fills the input, and warns for a non-git folder.
6. tsc, eslint and all tests pass (the lead engineer runs them).

## Report when done
Files created, files modified, decisions, known limitations, remaining issues.
