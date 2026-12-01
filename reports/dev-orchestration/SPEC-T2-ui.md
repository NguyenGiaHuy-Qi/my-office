# Task T2: Development Orchestration workspace (UI)

You are continuing in the same worktree where you implemented T1 (the backend). Build the dedicated
"Development" workspace inside My Office's existing UI. Do not create a separate app or page.

## Context (read these first)
- `src/components/office/AntigravityDrawer.tsx` + `src/office/ui/antigravity-view.js`: the pattern to follow. The TSX is static markup only; the vanilla JS view fills it with `innerHTML` built through an `esc()` helper, calls `/api/antigravity/*` with `?k=TOKEN` (import `TOKEN` from `../net/live.js`), and reports errors with `toast` from `./activity.js`.
- `app/page.tsx` mounts the drawers; `src/components/office/TopBar.tsx` has the toolbar buttons (e.g. `#btn-antigravity` with `data-icon="rocket"`); `src/office/main.js` registers view modules in `MODULES` and `LIST` (see how `uiAntigravityView` is added).
- `src/styles/drawers.css`: reuse the existing `.agy-*` classes (`agy-grid`, `agy-card`, `agy-pill is-ok|is-bad|is-warn`, `agy-table`, `agy-pre`, `agy-form`, `agy-muted`, `agy-bad`) and `tools-section`, `tools-nav-bar`, `tools-nav-btn tab`, `tb-btn`. Add only what is missing, under a `/* Development workspace */` comment.
- Live events: the server broadcasts `{k:'antigravity', e}` on the office's live stream. `e.type === 'pipeline'` carries `{id, status, step, stepStatus}`. The stream is dispatched in `src/office/demo/demo.js` (the `if/else if (d.k === ...)` chain near the `'trophies'` branch).
- Backend from T1: `GET/POST /api/antigravity/models`, `GET/POST /api/antigravity/pipelines`, `GET /api/antigravity/pipelines/:id`, `POST /api/antigravity/pipelines/:id/decision`, `POST /api/antigravity/pipelines/:id/resume`, `GET /api/antigravity/sessions/:id/logs?limit=80`, `GET /api/antigravity/sessions/:id/files`. The pipeline record carries the fields `title, kind, masterTask, status, finalStatus, modelSelection, analysis, acceptanceCriteria, testStrategy, subtasks[{id,title,status,sessionId,branch,worktree,files,diffStat,modelUsed,reviews{claude[],codex},defects[],rounds[],corrections,blocked,tests}], steps[], gates{requirements,implementation,testing,regression,security,build,evidence}, delivery, approval, maxCorrections`.

## Deliverables
1. `src/components/office/DevDrawer.tsx`: `<aside className="drawer drawer--wide drawer--workbench drawer--dev" id="dr-dev" hidden aria-label="Development">`, with a header (title "Development", status line `#dev-status`, close button `data-close`) and a tab bar `#dev-tabs` with tabs:
   - `dashboard`: section A
   - `new`: section B
   - `models`: section C
   - `task`: sections D–H for the selected task, with its own sub-nav: monitor, reviews, iterations, quality, delivery
2. `src/office/ui/dev-view.js` exporting `setup` (same pattern as antigravity-view.js). It renders:
   - **A. Dashboard**: counts of tasks by status (active = planning/implementing/reviewing/qa, awaiting approval, failed/interrupted, completed = approved, and finalStatus counts) plus a table of tasks (title, kind, status, finalStatus, model, subtasks, updated). Clicking a row opens it in the `task` tab.
   - **B. New task form**: kind select (feature, website, skill, refactor, bugfix, api, ai-tool), title, description (the master task), project folder, acceptance criteria (textarea, one per line), test command, regression command, build command, model select (BEST_AVAILABLE first, then the ids from `/models`), max correction cycles (1–3, default 3). Submit POSTs `/pipelines` with `{title, kind, masterTask, dir, acceptanceCriteria:[...lines], testCommand, regressionCommand, buildCommand, model, maxCorrections}`. Show API errors verbatim (e.g. model unavailable) and never pick another model.
   - **C. Models**: the available ids, the configured default and rank, and which model BEST_AVAILABLE resolves to now. The user can change the default (select) and save through `POST /models`, with a confirm(). State that agy exposes ids and labels only.
   - **D. Monitor**: pipeline status and the current step from `steps`. Per subtask: status, session id, branch, requested model vs `modelUsed` (mark a mismatch red; `modelVerified:false` shows "not reported"), files changed and diffStat. Show the live events of the subtask whose session is running (`/sessions/:id/logs`) and its file list (`/sessions/:id/files`).
   - **E. Reviews**: per subtask and round, the Claude reviews (verdict, summary, criteria met/unmet, issues with severity pills and category, file), then the Codex review.
   - **F. Iterations**: current round / maxCorrections per subtask; the `rounds` table (round, verdict, open defects, tests passed/failed, regression flag, diffHash first 8 chars); the defects table with status open/recurring/resolved; `blocked` reason in red.
   - **G. Quality gates**: the 7 gates with PASS/FAIL/NOT_VERIFIED/BLOCKED pills and reasons, plus the acceptance criteria and test results.
   - **H. Delivery**: finalStatus (COMPLETE / COMPLETE_WITH_LIMITATIONS / BLOCKED / FAILED), summary, changed files, model (requested, resolved, source, used), timeline (steps with times), review history, tests, limitations, cycles used. Show the Approve…/Reject… buttons when `status === 'awaiting_approval'` (with confirm(); the text says nothing is merged) and the printed merge commands after approval. Show Resume… for `interrupted`/`failed` tasks.
3. Real-time: in `src/office/demo/demo.js` add one branch: `else if (d.k === 'antigravity') window.dispatchEvent(new CustomEvent('office:antigravity', { detail: d.e }));`. dev-view.js listens to `office:antigravity` and reloads at most once per second while the drawer is open. Also poll every 10 s as a fallback. Never show fabricated progress: show only `status`, `steps` and real events.
4. Register the view: `app/page.tsx` (`<DevDrawer />` next to `<AntigravityDrawer />`), TopBar button `<button id="btn-dev" className="tb-btn" type="button" aria-pressed="false" title="Development orchestration"><span data-icon="timeline"></span><span className="lbl">Development</span></button>` placed after `#btn-antigravity`, and `src/office/main.js` (import `* as uiDevView from './ui/dev-view.js'`, add to `MODULES` and `LIST` like `uiAntigravityView`).
5. Accessibility: tabs use `role="tab"` and `aria-selected`; form controls have labels; status lines use `role="status"`.

## Constraints
- Escape every server-provided string with `esc()` before inserting HTML. Never use agent-written text unescaped.
- No new dependencies, no framework changes, no build config changes.
- Do not modify any other drawer's behaviour. Keep `antigravity-view.js` working (its Pipelines tab may stay).
- Use only the API listed above. If a field is missing on an old pipeline record, render "—" instead of throwing.

## Acceptance criteria
1. The "Development" button opens the drawer; all 4 tabs and the 5 task sub-sections render with real data from the API.
2. A task can be created from the form; its model choice is sent verbatim; an API error is shown.
3. Live `office:antigravity` events refresh the open drawer; there are no fake percentages.
4. Old pipeline records (without the T1 fields) render without errors.
5. `npx tsc --noEmit` and `npx eslint` on the changed files are clean (the lead engineer runs them).

## Report when done
Files created, files modified, implementation decisions, known limitations, remaining issues.
