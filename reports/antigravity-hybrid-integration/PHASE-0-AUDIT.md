# Phase 0 — Hybrid Antigravity Integration Audit

Date: 2026-11-28 · Branch: `feature/phase-2-universal-orchestration` · Auditor: Claude Code

Every claim below was observed on this machine during the audit; commands are listed so they can be re-run.

## 1. Installed Antigravity environment

| Item | Finding | Evidence |
|---|---|---|
| CLI binary | `C:\Users\LENOVO\.gemini\bin\agy.exe` — **not on PATH** | `which agy` fails; file exists |
| CLI version | `1.5.16` (`agy.version.json` still says 1.5.9; ACP reports 1.5.18 for its server) | `agy --version` |
| Auth | Logged in (Google OAuth). `agy models` lists 10 models | `agy models` |
| Headless | **Works.** `-p … --output-format json` → `{conversation_id,status:"SUCCESS",response,duration_seconds,num_turns,usage}` | probe in scratch repo, 34 s |
| Stream JSON | **Works.** NDJSON lines `{"event":"init"}`, `{"event":"step_update","step_update":{step_index,state,step_type,tool_name,tool_info.parameters.Path,text_delta,usage}}`, `{"event":"result","result":{…}}` | probe wrote `hello.txt` via `write_file` |
| Modes | `--mode accept-edits\|auto\|plan` | `agy --help` |
| Continuation | `--conversation <id>` / `-c` (most recent) | `agy --help` |
| Timeout | `--print-timeout` (Go duration) | `agy --help` |
| Permission bypass | `--dangerously-skip-permissions` exists — **never used by My Office** | — |
| ACP | **Works.** `agy acp` = JSON-RPC 2.0 NDJSON over stdio. `initialize` → `protocolVersion:1`, `loadSession:true`, `sessionCapabilities:{resume,close,load,list}`. `session/new {cwd,mcpServers}` → `sessionId`. `session/prompt` streams `session/update` notifications (`agent_thought_chunk`, `tool_call`, `tool_call_update`, `agent_message_chunk`, `usage_update`, `session_info_update`) and returns `{stopReason:"end_turn",usage}` | `scratchpad/acp-probe.mjs`, wrote `acp.txt` |
| ACP permissions | `write_file` inside cwd ran **without** a `session/request_permission` request under the user's current global policy (`autoExecutionPolicy: EAGER`). Permission requests are therefore policy-dependent; the client must still handle them | probe log |
| Remote Control daemon | `agy remote-control status` → `Daemon status: not registered`. `start` registers a boot-time daemon (`--session` = login-scoped) | `agy help remote-control` |
| `--remote-control` session flag | Accepted, run succeeded, but CLI log shows `[RemoteControl] RemoteControlEnabled value: false` / `Session toggle is off, staying disconnected`. The `remoteControlEnabled` user setting is off; `--settings '{"remoteControlEnabled":true}'` is rejected (`unknown setting`) | `~/.gemini/antigravity-cli/cli.log` |
| Desktop App | `C:\Users\LENOVO\AppData\Local\Programs\antigravity\Antigravity.exe`, version `44.9.1`, not running. URL protocol `antigravity://` registered to it | registry `HKCU\Software\Classes\antigravity` |
| Antigravity IDE (separate) | `D:\mã đăng page\Antigravity IDE\` (VS Code fork) — not part of this integration | — |
| App ↔ CLI shared state | Both use `~/.gemini`; CLI conversations live under `~/.gemini/antigravity-cli/conversations`, App/IDE under `~/.gemini/antigravity/…`. **No evidence that headless `-p` conversations appear in the App.** | directory listing |

## 2. Existing My Office code

| Area | State | Gap |
|---|---|---|
| `server/antigravity-runs.mjs` | Watches `.db` mtimes only (presence signal) | No execution |
| `server/orchestration/adapters/antigravity-adapter.mjs` | `-p --output-format json/stream-json`, `--mode`, cancel via process tree kill | Parser does not understand the real `event/step_update/result` schema; no conversation id, no continuation, no file-change collection |
| `server/workflows.mjs` | `PROVIDERS` already includes `antigravity`; dispatch in `index.mjs` runs agy in a managed worktree | Result is raw JSON string; worktree evidence (diff) not captured |
| `server/control/control-manager.mjs` | Antigravity start runs agy **directly in the caller's folder (no worktree)** | Violates workspace isolation; fixed in Phase 6 |
| `server/worktrees.mjs` | `create/seed/release/cleanup`, owner map, branch `myoffice/<uuid>` from `HEAD`, leaves main checkout untouched | Reused as-is |
| QA | `server/orchestration/qa/quality-gate-engine.mjs` (functional / security / requirementCoverage gates) | Reused for pipeline gates |
| Claude / Codex adapters | `claude.cmd -p --output-format json`, `codex.cmd exec --json --sandbox …` — both verified working today | Reused for review steps |
| Frontend | Next static drawers (`src/components/office/*Drawer.tsx`) + vanilla controllers (`src/office/ui/*-view.js`) registered in `src/office/main.js`, opened from `TopBar.tsx` buttons | New drawer follows the same pattern |

Baseline test suite (`node --test`): 599 tests, 579 pass, **13 fail before any change**. Some (e.g. `antigravity-execution.test.mjs`) pass when run alone — they make live CLI calls and time out under full-suite load.

## 3. Decisions

1. **Autonomous CLI** profile = `agy -p --output-format stream-json --mode accept-edits` in a My Office worktree. Continuation = `--conversation <id>` in the same worktree.
2. **Stateful ACP** profile = one managed `agy acp` process per session; `session/load` used to resume after the process dies or the server restarts.
3. **Supervised CLI + Remote Control** profile = `agy -p … --remote-control`. It is offered but reported as **`remote: disconnected`** until the user turns on Remote Control in Antigravity (the `remoteControlEnabled` setting) — My Office will not flip that setting or register the boot daemon on its own; both are exposed as explicit, approval-gated actions.
4. App integration is limited to documented/observable surfaces: process detection, executable + version, protocol handler, `agy remote-control start|status|stop`, and launching the App. No private App API is called; the App's SQLite/protobuf state is not read.
5. `--dangerously-skip-permissions` is never passed. ACP permission requests are auto-answered only for edit/read tools whose paths are inside the task's owned worktree; everything else waits for a human decision via the API/UI and is rejected on timeout.
