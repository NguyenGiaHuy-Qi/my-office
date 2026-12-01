# Phase 2 — Implementation Changelog

## Summary of Changes

Phase 2 was executed strictly within the approved boundaries without extending into Phase 3 or Phase 4.

### 1. `server/workflows.mjs`
* Added `antigravity` and `claude-code` to `PROVIDERS` set alongside `codex-cli`.
* Implemented automatic provider identifier normalization (`'gemini'` -> `'antigravity'`, `'claude'` -> `'claude-code'`, `'codex'` -> `'codex-cli'`).
* Removed `codex-cli` monopoly on `expectedArtifacts`. All three providers can now declare and produce expected artifacts.
* Added monotonic sequence numbering (`seq`) and event IDs (`${w.id}:${seq}`) to all events.
* Added `getEventsSince(workflowId, lastEventId)` for standard SSE `Last-Event-ID` stream reconnection.
* Added automated `.bak` backup persistence and corruption recovery in `load()`.
* Corrected workflow terminal status when tasks are cancelled without failures.

### 2. `server/orchestration/workspace/worktree-manager.mjs`
* Added `checkMainRepoStatus()` to inspect main repository uncommitted files (modified tracked, untracked, staged).
* Guaranteed explicit base commit resolution via `git rev-parse ${baseBranch}` on worktree creation.
* Added agent context warning when uncommitted changes exist in the main repository.
* Enhanced `.workspace-lock.json` with `baseCommit`, `ownerTaskId`, `ownerAgentId`, and `pid`.
* Enforced cleanup guards and task ownership validation to prevent accidental deletion of running or dirty worktrees.
* Added automated stale directory prune recovery if a prior task crashed without cleanup.

### 3. `server/orchestration/engine/handoff-engine.mjs`
* Added `sanitizePermissionDirectives()` to neutralize permission escalation attempts in summaries, contracts, decisions, and issues.
* Enforced end-to-end secret redaction on all handoff fields before persistence and transmission.

### 4. `.gitignore`
* Added `/.orchestration-worktrees/` to ensure temporary agent worktrees do not pollute git status.

### 5. Automated Test Suites (`tests/orchestration/`)
* Created 13 automated test suites covering all required integration behaviors.
* Created `run-phase-2-tests.mjs` master runner verifying 13/13 passing tests.
