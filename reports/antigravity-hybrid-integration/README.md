# Hybrid Antigravity Integration — Implementation Report

Date: 2026-11-28 · Branch: `feature/phase-2-universal-orchestration` (nothing committed) · Phase 0 audit: [PHASE-0-AUDIT.md](PHASE-0-AUDIT.md)

## Acceptance criteria

| | Criterion | Result | Evidence |
|---|---|---|---|
| A | Claude delegates a real task to Antigravity | **PASS** | Claude Code called `POST /api/antigravity/tasks` on an isolated server (port 4320, scratch data dir). Real agy 1.5.18 session `agy_3405a61b…`, conversation `dcfdb46f…` |
| B | Antigravity runs in an isolated workspace | **PASS** | Ran in worktree branch `myoffice/a3f2b278…`; the source repo kept only its uncommitted `NOTES.md` |
| C | Output, status, logs, file changes captured | **PASS** | `/output`, `/logs` (tool events, stderr), `/files` → `A src/slug.js`, `A test/slug.test.js` + full diff |
| D | App connects to a verified supervised session | **PASS for the Remote Control browser view, both directions; Desktop App not tested.** Details are in [Remote Control verification](#remote-control-verification) below. Earlier evidence: | Supervised sessions connect: headless `--remote-control` runs logged `Connection status: Connected` (instances `fd656f97…`, `f8eb23f7…`) and closed when the run ended. Live check at 18:07–18:10: interactive `agy --remote-control` session, instance `3485a67e-99ae-4ded-aec3-02ae2dd9a49b`, opened in Edge at `https://antigravity.google.com/r/<instance>` (the link format from Antigravity's Remote Control docs). The user saw it connected there, and the session's own log shows that same browser joining: WebRTC session `5f0258ba…`, `TransportMultiplexer upgraded to authenticated WebRTC DataChannel`. My Office now reports this as `viewerAttached: true`. Not tested: a message sent from the browser view reaching the CLI (the TUI was still on its first-run screen). Not tested: the desktop App attaching; server flag `enable-desktop-remote-control-federation=false`. Correction to the first version of this report: `RemoteControlEnabled value: false` is only the saved default, which `--remote-control` overrides per session. |
| E | Claude receives and reviews the result | **PASS** | Manual: Claude found real bug (CJS in a `"type":"module"` package, 0/5 tests) → correction via `resume` in the same conversation → 5/5 pass. Pipeline: Claude review #1 `changes_requested`, after the fix `approve` |
| F | Codex reviews independently | **PASS** | Pipeline `pipe_44bf0873…`: `codex exec --sandbox read-only` → `approve` ("node --test passes all 6 tests") |
| G | Claude / Codex functionality intact | **PASS** | Full suite before: 599 tests, 13 fail. After: 615 tests, 12 fail. Every failure is either in the baseline list or is a live-CLI test that passes when run alone (`discovery.test.mjs`, `scratch/audit/test-e2e-workflow.mjs`). |
| H | No user changes lost | **PASS** | All files that were modified or untracked before the work are still there. Edits to `server/index.mjs` were made in place, around the user's existing changes. |

## Remote Control verification

Run on 2026-11-28 against agy 1.5.19. Session: interactive `agy --remote-control --mode plan --log-file …`, PID 8660, in the scratch repo (only its untracked `NOTES.md` is present; no production workspace involved). Instance `3485a67e-99ae-4ded-aec3-02ae2dd9a49b`, hostname `laptop-aig767ed-stellar-corona`. Evidence: [evidence/remote-control-log.txt](evidence/remote-control-log.txt) (log excerpt, trace ids redacted) and [evidence/remote-ok-browser.jpg](evidence/remote-ok-browser.jpg).

| Check | Status | Evidence |
|---|---|---|
| CLI first-run completion | **NOT DONE** | The TUI is still on its color-scheme screen. Claude can't press keys in a running terminal program: computer use gives terminals click-only access, the Claude app itself can't be controlled, and injecting console input with a script would get around that limit. It wasn't needed for the checks below, and My Office's headless and ACP profiles never show this screen. |
| Browser attachment | **PASS** | 18:10:34: the session log shows the browser joining as session `5f0258ba…`. 18:21–18:22: Claude, through the Claude in Chrome extension, opened the instance from the dashboard list. The page URL was `/u/1/r/3485a67e-99ae-4ded-aec3-02ae2dd9a49b-v2`, and the sidebar showed `laptop-aig767ed-stellar-coro…` online. |
| Authenticated WebRTC transport | **PASS** | 18:10:37: `TransportMultiplexer upgraded to authenticated WebRTC DataChannel` for instance `3485a67e…`. |
| Browser-to-CLI message delivery | **PASS** | 18:22:12.6: `reply REMOTE-OK` sent from the browser. 18:22:14.50: PID 8660's own log has `SEND_USER_CASCADE_MESSAGE … cascade_id:dca4809e-3ae4-4c58-937c-ec861433013f`. The local conversation store `~/.gemini/antigravity-cli/conversations/dca4809e….db` was created at 18:22:14 and holds the prompt, with the browser's user agent. |
| CLI execution | **PASS** | 18:22:15 and 18:22:17: PID 8660 made model calls (`streamGenerateContent`). The second has response id `…DUPLWWosUP8Kva0A8`, the same one stored next to the answer `REMOTE-OK` in the local `.db` (last written 18:22:18). |
| CLI-to-browser response | **PASS** | By 18:22:24 the browser showed `REMOTE-OK` under the prompt, in conversation `dca4809e…`. Screenshot: `evidence/remote-ok-browser.jpg`. |
| Display in the local TUI | **NOT VERIFIED** | The TUI stayed on its first-run screen. The remote prompt opened a new conversation on the instance; it was not typed into the TUI's prompt box. |
| Antigravity Desktop App integration | **NOT TESTED** | Remote Control used the web dashboard, not the desktop App. The desktop App wasn't launched; computer-use access to it was declined. Server flag `enable-desktop-remote-control-federation=false`. App detection (path, version, `antigravity://` handler) is verified. |
| Claude Code integration readiness | **READY** | Claude Code drives Antigravity through My Office: `POST /api/antigravity/tasks` with the `autonomous`, `supervised` or `acp` profile (criteria A–F). For supervised sessions, My Office now shows whether a browser is attached, gives the `-v2` dashboard link, and lists prompts that reached the CLI (`remote.prompts`). |

Findings that changed the code:
- The dashboard link is `https://antigravity.google.com/r/<instance>-v2`. The form printed in the docs (`/r/<instance>`) returned "Instance unavailable". With several Google accounts signed in, the browser adds `/u/<n>/`, and the account must match the CLI's. Here the browser's default account differed from the CLI's, so the instance list was empty until Claude switched to the CLI's account, which was already signed in; no password was entered.
- Every prompt the agent accepts, from the TUI or from the browser view, logs `SEND_USER_CASCADE_MESSAGE … cascade_id:<conversation>`. In a My Office supervised run, an id other than the run's own conversation comes from the remote side.

## Verified capabilities (live, against the real CLIs)

- **Headless + stream JSON** (`init` / `step_update` / `result`): parsed into tool, text and result events, with the conversation id.
- **Session continuation** with `--conversation <id>`, in the same worktree.
- **ACP** (`agy acp`, JSON-RPC over stdio): `initialize` → `session/new` → two stateful `session/prompt` turns (the agent remembered turn 1).
- **ACP recovery**: the agy process tree was killed. The next prompt started a new process, ran `session/load` on the same ACP session id, and the agent still had its history.
- **Server restart**: a session survived a restart of My Office. Sessions that were running at the restart become `interrupted` and can be resumed.
- **Pipeline**, end to end: Claude plan → agy implement → Claude review (asked for a fix) → agy fix → Claude approve → Codex approve → `node --test` in the worktree (6/6) → QA gates passed → `awaiting_approval`. Nothing was merged.
- **Health**: CLI path and version, sign-in (10 models), RC daemon status, App path and version, running state, `antigravity://` handler.

## Defects found by the live runs and fixed

1. Headless agy **auto-denies shell commands** but still says `SUCCESS` with an empty response. My Office now reads `denied_actions` and the stderr notice and marks the turn `failed` with the reason. CLI prompts tell the agent to use file tools only; the ACP profile is the way to approve commands.
2. agy **wrote outside its worktree** once: it mangled a long path and dropped some folder names. Every turn's edited paths are now checked against the worktree. A stray write marks the turn `failed` and lists the paths; they are not deleted automatically. Prompts now give the exact workspace root and ask for relative paths. (The stray files from the test run are under `%TEMP%\claude\9fcbd84a8ff21430\89d0fad8-396e-4e33-a9d2-c7596f5bacb5\` — test data only.)
3. ACP reports Windows paths as `/C:/…`. They are now normalized before the permission and worktree checks.
4. `server/control/control-manager.mjs` ran Antigravity **directly in the caller's folder**. It now goes through the provider, so each run gets its own worktree.
5. Remote Control state is read from the run's own `--log-file`. A session is `connected` only on agy's `Connection status: Connected` line, and `ended` once that connection closes. `disconnected` is reported only when Google's server flag is off. The instance id is recorded so it can be matched in the Remote Control list. `viewerAttached` turns true when a browser view joins the session (the tunnel switches to WebRTC). `url` is the working dashboard link (`…/r/<instance>-v2`). `prompts` lists each accepted prompt with its time and conversation id. The Sessions tab shows "browser view attached" and an "open in browser" link while the session is connected.

## Safety

- `--dangerously-skip-permissions` is refused by `assertNoBypass` at every spawn point (CLI and ACP).
- ACP permission policy: only `read`, `edit` and `search` with every path inside the owned worktree are allowed automatically. Shell, delete, move, fetch, unknown tools, or any outside path wait for a human (UI or API). Requests nobody answers are rejected after 5 minutes.
- One running turn per session, and a worktree used by a running session cannot be driven by another (`busyWorktree`).
- Starting or stopping the Remote Control daemon requires `approved: true` (HTTP 428 without it), and the UI asks for confirmation.
- Pipeline approval only records the decision and prints the `git merge --no-ff <branch>` commands. My Office never merges.
- Claude runs with `--permission-mode plan` and Codex with `--sandbox read-only`. Agent-written text reaches them only on stdin.

## Changed files

New:
- `server/antigravity/` — `provider.mjs` (unified interface), `cli-adapter.mjs`, `acp-client.mjs`, `output-parser.mjs`, `session-manager.mjs`, `permission-manager.mjs`, `health-check.mjs`, `pipeline.mjs`, `api.mjs`
- `src/components/office/AntigravityDrawer.tsx`, `src/office/ui/antigravity-view.js`
- `tests/antigravity/provider.test.mjs`, `tests/antigravity/pipeline.test.mjs`, `tests/fixtures/fake-agy.mjs`
- `reports/antigravity-hybrid-integration/`

Edited (small, additive):
- `server/index.mjs` — provider and pipeline construction, `/api/antigravity` route, workflow dispatch and cancel for `antigravity`, `antigravityProvider` passed to the control manager
- `server/control/control-manager.mjs` — Antigravity start and cancel go through the provider (the old adapter path remains as a fallback)
- `app/page.tsx`, `src/components/office/TopBar.tsx` (new "Antigravity" button), `src/office/main.js`, `src/styles/drawers.css`

## Unified provider interface

`detect() · healthCheck() · executeTask() · createSession() · resumeSession() · cancelTask() · getTaskStatus() · getTaskOutput() · getFileChanges() · collectLogs()`, plus `closeSession`, `remoteControlStatus/Start/Stop`, `openApp`, and `permissions.{listPending,respond}`.

Profiles: `autonomous` (CLI), `supervised` (CLI + `--remote-control`), `acp` (stateful).

## API (loopback + token; POST also requires same origin and a JSON body)

```
GET  /api/antigravity/health[?fresh=1]
GET  /api/antigravity/sessions                 POST /api/antigravity/sessions        {dir, profile}
POST /api/antigravity/tasks                    {prompt, dir, profile?, mode?, model?, timeoutMs?, wait?}
GET  /api/antigravity/sessions/:id[/output|/files|/logs]
POST /api/antigravity/sessions/:id/resume|cancel|close
GET  /api/antigravity/permissions              POST /api/antigravity/permissions/:id {decision}
GET  /api/antigravity/remote-control           POST …/remote-control/start|stop      {approved:true}
POST /api/antigravity/app/open
GET|POST /api/antigravity/pipelines            GET …/pipelines/:id   POST …/pipelines/:id/decision {decision}
```

Claude Code delegation example:

```
curl -s -X POST -H "content-type: application/json" http://127.0.0.1:4310/api/antigravity/tasks \
  -d '{"dir":"D:/path/repo","prompt":"...","wait":true}'
```

With `wait: true`, Node's `fetch` drops the request after 300 s (undici header timeout). Use curl, or poll `GET /sessions/:id`.

## Remaining limitations

- **Remote Control, still open**:
  - The desktop App attaching to a CLI session is not tested.
  - The TUI first-run screen and the remote prompt showing in the local TUI are not verified (see the table above).
  - Headless supervised runs are reachable only while their turn runs. For remote steering, use an interactive `agy --remote-control` session.
  - The Claude extension in Microsoft Edge is not connected to this Claude Code session; `switch_browser` found no other browser. All browser steps ran in Google Chrome through Claude in Chrome. No cookies, passwords or tokens were read.
- Worktrees branch from `HEAD`, so uncommitted changes in the main checkout are not visible to agents, by design. Worktrees have no `node_modules`.
- Headless CLI profiles cannot run shell commands (agy limitation). Use ACP when commands need approval.
- Control Center UI: built with `OFFICE_DIST_DIR=.next-agy next build` (the live `.next` was not touched) and loaded on the isolated server. Overview, Sessions (with detail), Pipelines and Permissions all rendered the real data. `tsc --noEmit` and ESLint on the changed files are clean. Live events are polled every 3 s, not pushed. Sessions recorded before the fixes still show their old verdicts.
- **Live server (4310)**:
  - **API:** the watchdog restarted the server at 18:31, so it now runs the new code. `GET /api/antigravity/health` reports agy 1.5.19, signed in, 10 models.
  - **Claude delegation on the live server:** at 18:34:49 Claude sent `POST /api/antigravity/tasks` (autonomous profile, scratch repo). Session `agy_f24377f7…`, conversation `02ff4826…`, completed at 18:35:17. It ran in worktree branch `myoffice/0c0ffb12…` under `data/worktrees` and created `src/sum.js` and `test/sum.test.js`. Claude reviewed both files and ran the tests in the worktree: 3/3 pass. The source repo kept only its untracked `NOTES.md` on commit `11d6f05`. The session was closed and nothing was merged.
  - **UI:** `.next` was rebuilt with the Antigravity drawer; the old build is copied to `.next-backup-20261128` (git-ignored). The rebuild removed the old build's asset files while the server was still running. The live page then returned 500 for them, until they were copied back from the backup without overwriting anything. With the user's approval, the server (PID 19168) was stopped at 18:37. It was started again at 18:38:53 with `scripts/start-unattended-hidden.vbs`, because the watchdog had not relaunched it within 2 minutes; it is now PID 10740. Checks on the restarted server:
    - All 10 page assets answer 200.
    - `#btn-antigravity` opens the "Antigravity Control Center" with live data: CLI 1.5.19 signed in, ACP available, App 44.9.1 installed but not running, RC daemon not registered.
    - The Sessions tab lists `agy_f24377f7…` (autonomous, closed, 2 files, branch `myoffice/0c0ffb12…`).
    - The only console error comes from the existing notification service worker (`/sw.js` answers 200, but the built-in browser won't register it). That code is untouched by this work.

    To roll back the UI, replace `.next` with `.next-backup-20261128` and restart the server.
  - **Next.js:** `next build` prints a known-vulnerability notice for the installed version and exits with an error the first time; running it again completes. No upgrade was run.
- **Test session end**: the interactive Remote Control session (PID 8660) ended by itself at about 18:26, after the checks above. Its last log line is a dropped TURN connection. It was not stopped by Claude.

## Rollback

All of this work is uncommitted. To remove it while keeping your own changes:

1. Delete the new files: `server/antigravity/`, `src/components/office/AntigravityDrawer.tsx`, `src/office/ui/antigravity-view.js`, `tests/antigravity/`, `tests/fixtures/fake-agy.mjs`, `reports/antigravity-hybrid-integration/`.
2. Revert only these hunks (not whole files — `server/index.mjs` also contains your earlier uncommitted changes): `git diff server/index.mjs server/control/control-manager.mjs app/page.tsx src/components/office/TopBar.tsx src/office/main.js src/styles/drawers.css`, then remove the Antigravity hunks by hand or with `git add -p` / `git checkout -p`.
3. Optional: remove leftover agent worktrees with `git worktree list` / `git worktree remove <path>` (only ones under `data/worktrees`).
