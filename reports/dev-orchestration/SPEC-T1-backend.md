# Task T1: Development Orchestration engine (backend)

Repository: My Office (Node 22, ES modules, no new npm dependencies). You work in a git worktree of it.
Extend the EXISTING Antigravity pipeline. Do not create a separate server, app or project.

## Context (read these first)
- `server/antigravity/pipeline.mjs`: the Claude plan -> Antigravity implement -> Claude review -> Codex review -> tests -> QA gates -> awaiting_approval pipeline. Persists to `pipelines.json`. Extend this file; keep its exports `runCli, extractJson, normalizeReview, normalizePlan, topoOrder, createPipeline` working.
- `server/antigravity/api.mjs`: `/api/antigravity/*` routes (loopback + token; POST needs same-origin JSON). Add routes here.
- `server/antigravity/output-parser.mjs`: `parseLine` turns agy stream-json into events. The real `init` event is `{"event":"init","conversation_id":"...","init":{"model":"gemini-4-hydrogen-xhigh","cwd":"...","tools":[...]}}` (verified live, agy 1.5.19).
- `server/antigravity/provider.mjs`: `executeTask({prompt, dir, profile, model, ...})` already passes `model` to `agy --model`. `healthCheck()` returns `auth.modelIds` (ids from `agy models`).
- `server/orchestration/qa/quality-gate-engine.mjs`: reuse `createQualityGateEngine().evaluateGates` (the pipeline already does).
- `tests/antigravity/pipeline.test.mjs` and `tests/antigravity/provider.test.mjs`: existing tests (node:test). They must keep passing.

Verified facts about agy 1.5.19 (do not re-derive):
- `agy models` prints `id<TAB>label` only: gemini-4-hydrogen-xhigh, gemini-4-hydrogen-high, gemini-4-hydrogen-medium, gemini-4-hydrogen-low, gemini-3.8-flash-high, gemini-3.8-flash-medium, gemini-3.8-flash-low, claude-sonnet-4-6, claude-opus-4-6-thinking, gpt-oss-120b-medium. No capability metadata is exposed.
- An unknown `--model` makes agy exit with `status:"ERROR"` and `error:"invalid model selection ..."`. It never falls back silently.
- Reasoning effort is part of the model id (…-xhigh/-high/-medium/-low).

## Deliverables

### 1. `server/antigravity/model-selection.mjs` (new)
- `export const BEST_AVAILABLE = 'BEST_AVAILABLE'`.
- `export const DEFAULT_RANK = ['gemini-4-hydrogen-xhigh','gemini-4-hydrogen-high','claude-opus-4-6-thinking','gemini-4-hydrogen-medium','claude-sonnet-4-6','gemini-4-hydrogen-low','gemini-3.8-flash-high','gpt-oss-120b-medium','gemini-3.8-flash-medium','gemini-3.8-flash-low']` (strongest first: flagship family, then highest effort tier).
- `export function createModelConfig({ file })`: JSON store `{ default: 'BEST_AVAILABLE', rank: DEFAULT_RANK }` at `file`. Methods `get()` and `set({ default, rank })`. `set` validates: `default` is BEST_AVAILABLE or a non-empty id matching `/^[\w.-]{1,80}$/`; `rank` is an array of such ids, max 30. Write atomically (tmp + rename), like `pipeline.mjs` flush.
- `export function selectModel({ requested, available, rank = DEFAULT_RANK })`. Returns `{ requested, resolved, source, available, rank, limitations }`.
  - `requested` missing or BEST_AVAILABLE: `source:'default'`, `resolved` = first id of `rank` that is in `available`. If none is, use `available[0]` and add the limitation "No ranked model is available; used the first model agy lists". If `available` is empty, throw `code:'noModels'`.
  - Any other `requested`: `source:'user'`. If not in `available`, throw an Error with `code:'modelUnavailable'` and a message naming the model and the available ids. Never substitute another model.
  - Always add the limitation: "agy exposes model ids and labels only; BEST_AVAILABLE follows the configured ranking (model family, then reasoning-effort tier), not a capability API."

### 2. Executed model is verified, not assumed
- `output-parser.mjs`: the `init` event gains `model: o.init?.model || null`.
- `provider.mjs`: when a CLI turn receives the init event, store `turn.model` (the model agy reports it ran). Keep everything else unchanged.
- In the pipeline, after each Antigravity turn record `sub.modelUsed` from the session's last turn. If it is set and differs from the pipeline's resolved model, fail the subtask with "Model substituted: requested X, agy ran Y". If agy reported no model, record `modelVerified:false` (do not claim it).

### 3. Pipeline (`createPipeline`) changes
New `start()` options (all optional, keep old ones):
- `title`; `kind` in `['feature','website','skill','refactor','bugfix','api','ai-tool']` (default 'feature', else `code:'badKind'`)
- `acceptanceCriteria: string[]` (max 30, each ≤ 500 chars)
- `model` (default BEST_AVAILABLE); `buildCommand`; `regressionCommand` (each ≤ 500 chars)
- `maxCorrections` default 3 (cap stays 3)
New dependencies of `createPipeline`: `models: async () => string[]` (available ids) and `modelConfig` (from §1). Both optional; when missing, behave as before with `model:null`.
- Resolve the model in `start()` before anything runs: `p.modelSelection = selectModel(...)`. Let `modelUnavailable`/`noModels` throw from `start()`, so the API returns an error and nothing runs. Pass `model: p.modelSelection.resolved` to `provider.executeTask`. (resumeSession keeps the session's model.)
- **Plan prompt.** Claude must return ONLY JSON:
  `{"analysis":{"objective":"","assumptions":[],"risks":[]},"acceptanceCriteria":[],"testStrategy":[],"subtasks":[{"id":"s1","title":"","objective":"","files":[],"constraints":[],"dependsOn":[],"acceptanceCriteria":[],"tests":[],"deliverables":[]}]}`.
  Include the kind, title, description and the user's acceptance criteria in the prompt. Store `p.analysis`, `p.testStrategy`, and `p.acceptanceCriteria` (user criteria first, then Claude's, deduplicated). `normalizePlan` must still accept the old `{subtasks:[{id,title,prompt,dependsOn}]}` shape. When `prompt` is absent, build the delegated prompt from the structured fields with these headings: Task ID, Objective, Context (master task), Files, Constraints, Dependencies, Acceptance criteria, Required tests, Deliverables. Add the reporting rule: "When done, report: files created, files modified, implementation decisions, tests written, known limitations, remaining issues. Do not change unrelated modules or expand the scope."
- **Review prompt.** Include the subtask's acceptance criteria. Ask for:
  `{"verdict","summary","criteria":[{"criterion","met":true|false}],"issues":[{"severity","category","title","detail","file"}]}`.
  `category` is one of `functional|architecture|quality|security|performance|regression|testing` (default 'functional'). `normalizeReview` keeps `criteria` (max 30) and `category`/`file` per issue.
- **Defect registry, per subtask (`sub.defects`).** Key = title lowercased with non-alphanumerics collapsed to '-'. After every Claude review round:
  - An issue whose key is new becomes `{key, severity, category, title, detail, file, firstRound, lastRound, attempts:1, status:'open'}`.
  - An issue already in the registry: `attempts++`, `lastRound` updated, `status:'recurring'`.
  - Open or recurring entries missing from this round become `'resolved'` (with `resolvedRound`).
- **Rounds (`sub.rounds`).** Push `{round, diffHash, verdict, openDefects, tests}` per review round. `diffHash` = sha256 of the diff text. `tests` = result of `runTests(p.testCommand)` in the worktree when `testCommand` is set, else null.
- **Loop guards.** Stop correcting and set `sub.blocked = reason` when:
  - (a) a defect reaches `attempts >= 3` (it is still there after two correction attempts): "Defect '<title>' persists after 2 corrections; reassess the approach";
  - (b) after a fix, `diffHash` equals the previous round's: "Correction produced no code change";
  - (c) tests passed in the previous round and fail now: record `regression:true` on the round and add a defect with category 'regression'. Correction continues, within `maxCorrections`.
  Never weaken or delete tests to pass.
- **Seven gates.** After QA, `p.gates = { requirements, implementation, testing, regression, security, build, evidence }`. Each is `{ status:'PASS'|'FAIL'|'NOT_VERIFIED'|'BLOCKED', reason }`:
  - requirements: PASS when every subtask's last Claude review approves and every criterion is `met:true`. FAIL otherwise. NOT_VERIFIED when no criteria were returned.
  - implementation: PASS when every subtask has file changes and its last Claude verdict is approve. BLOCKED when any `sub.blocked`. Else FAIL.
  - testing: `testCommand` results all pass gives PASS, any fail gives FAIL, no command gives NOT_VERIFIED.
  - regression: same rule with `regressionCommand` (run once per worktree at QA). No command gives NOT_VERIFIED.
  - security: reuse `qa.evaluateGates(...).gates.security`. FAIL if open or recurring critical/high defects in category security, or the Codex review lists any. NOT_VERIFIED if the Codex review errored and Claude raised no security issue. Else PASS.
  - build: same rule with `buildCommand`.
  - evidence: PASS when every subtask has a diff stat, at least one review, and its session id.
- **Final status.** `p.finalStatus`:
  - 'BLOCKED' if any gate is BLOCKED;
  - else 'FAILED' if any gate is FAIL;
  - else 'COMPLETE' if all gates PASS;
  - else 'COMPLETE_WITH_LIMITATIONS' (requirements, implementation and security PASS, the rest NOT_VERIFIED);
  - otherwise 'FAILED'.
  Keep `p.qa` (old shape) for compatibility. The pipeline still ends in `awaiting_approval`; never merge.
- **Delivery (`p.delivery`).** `{ summary, finalStatus, model:{...modelSelection, used:[...unique sub.modelUsed]}, changedFiles:[{subtask, path, status}], timeline:p.steps, reviews:[{subtask, reviewer, round, verdict, summary, issues}], tests:[{subtask, round, ...}], defects:{open, resolved, recurring}, limitations:[...modelSelection.limitations, ...gates NOT_VERIFIED reasons], cycles:{max:p.maxCorrections, used: per subtask corrections} }`.
- **Events.** Each `step()` also calls `onEvent({type:'pipeline', id, status, step:name, stepStatus})` so the UI updates live.
- **Resume.** New method `resume(id)`: only for status `interrupted` or `failed`. Re-runs `drive(p)` and skips subtasks already `reviewed`. Its implement step reuses `sub.sessionId` via `provider.resumeSession` when the session exists. Throw `code:'badState'` otherwise.

### 4. API (`api.mjs`)
- `GET /api/antigravity/models` returns `{ ok, models:[ids], config:{default, rank}, best: <resolved BEST_AVAILABLE or null> }`.
- `POST /api/antigravity/models {default, rank}` returns `{ ok, config }`. Validation errors give 400.
- `POST /api/antigravity/pipelines` passes the new fields. `modelUnavailable` gives 409, `noModels` 503, `badKind` 400.
- `POST /api/antigravity/pipelines/:id/resume` returns `{ ok, pipeline }`; `badState` gives 409.
- Routing receives `modelConfig` and `models` through the existing options object. In `server/index.mjs`, only add the `modelConfig` + `models` wiring next to the existing `createAntigravityPipeline(...)` call. models = `async () => (await antigravityProvider.healthCheck()).auth.modelIds || []`. Store the config at `path.join(DATA_DIR,'antigravity','models.json')`. Touch nothing else in index.mjs.

### 5. Tests: `tests/antigravity/dev-orchestration.test.mjs` (new, node:test, no network)
Use a fake `runCliImpl` (returns canned Claude/Codex JSON) and a fake provider object (`executeTask/resumeSession/getFileChanges` returning canned sessions/diffs). Cases with explicit expected values:
1. selectModel: BEST_AVAILABLE picks gemini-4-hydrogen-xhigh when listed, and gemini-4-hydrogen-high when xhigh is missing.
2. selectModel: user model not available throws `code:'modelUnavailable'`; nothing else is returned.
3. selectModel: empty list throws `noModels`.
4. start() with an unavailable user model throws, and `provider.executeTask` is never called.
5. The resolved model is passed to `executeTask`. If the fake session's last turn reports a different `model`, the subtask fails with "Model substituted".
6. Defect registry: round 1 issues A,B; round 2 issue B only. A is resolved, B is recurring with attempts 2.
7. Loop guard: the same defect three rounds in a row sets `sub.blocked`, and the gates give finalStatus 'BLOCKED'.
8. Loop guard: the same diffHash after a fix sets `sub.blocked` "Correction produced no code change".
9. Gates: approve + all criteria met + tests pass + build pass + regression pass + Codex approve gives finalStatus 'COMPLETE'. No commands gives 'COMPLETE_WITH_LIMITATIONS'. A failing test gives 'FAILED'.
10. normalizePlan accepts the old `{subtasks:[{prompt}]}` shape and the new structured shape (the delegated prompt contains "Acceptance criteria").
11. Persistence: a pipeline saved in `implementing` reloads as `interrupted`; `resume()` drives it again and skips `reviewed` subtasks.
12. output-parser: the init event exposes `model`.

## Constraints
- Do not change behaviour outside `server/antigravity/`, `tests/antigravity/` and the single wiring line(s) in `server/index.mjs`.
- No new dependencies. Keep the code style: small functions, the 2-space indentation, single quotes, no TypeScript.
- Existing tests in `tests/antigravity/*.test.mjs` must still pass unchanged.
- Never merge, push, or run git commands that change history.

## Acceptance criteria
1. Every item in §1–§5 is implemented.
2. `node --test tests/antigravity/` passes, including the 12 new cases.
3. An unavailable user-selected model is refused before any agent runs.
4. The executed model comes from agy's init event; a mismatch fails the subtask.
5. Loop guards stop at the specified conditions; the defect registry tracks open/resolved/recurring.
6. finalStatus follows the rules above exactly.

## Report when done
Files created, files modified, implementation decisions, tests written, known limitations, remaining issues.
Note: in this headless mode you cannot run shell commands (they are auto-denied); the lead engineer will run the tests.
