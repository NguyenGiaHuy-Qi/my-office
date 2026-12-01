# My Office: Universal Agent Orchestration Audit

**Date:** 2026-11-14  
**Scope:** Read-only audit of the current working tree and locally detectable agent tools. No production source, configuration, service, or trial state was changed.

## Executive assessment

My Office already contains useful pieces for a multi-agent platform: provider capability records, two orchestration paths, a Codex JSONL run manager, Claude task/background-session support, an Antigravity state watcher, Git worktrees, approval and security registries, handoff records, QA gates, process supervision, JSON persistence, and a GitHub repository inspector.

These pieces do not yet make one universal task runtime. The general orchestrator invokes a mostly read-only native executor; the master orchestrator dispatches through a separate control manager; Codex has a dedicated writable worktree runner; Claude has separate task/background paths; Antigravity has IDE/account observation but no verified task runner here. The key architecture work is consolidation around a provider-neutral execution contract and one authoritative workflow state machine, not adding another orchestration layer.

The host is Windows. `codex --version` reports **codex-cli 0.167.2**; `claude --version` reports **2.1.322 (Claude Code)**. The Antigravity adapter detects `C:\Users\LENOVO\.gemini\antigravity` and its `agentapi.bat`, but no `agy` or `antigravity` executable is on PATH; adapter verification is only **CONFIGURED / level 1**, with no version. Do not equate the private `agentapi.bat` or IDE presence with a supported headless integration. Google currently documents Antigravity CLI, headless mode, and ACP, but the supported CLI is not installed on this host.

**Recommendation:** keep My Office as the sole scheduler, retain native provider authentication, run each writable task in its own validated Git worktree, and make adapters translate a stable lifecycle/event contract. Start with one local runner per provider and a single durable task state store. Require review and explicit promotion of worktree changes into the user's checkout.

## 1. Existing architecture and reusable components

### Product and service

- Node.js ESM local server in `server/index.mjs`; Next.js App Router UI in `app/` and `src/components/`; Three.js view in `src/office/`.
- The server owns HTTP APIs, event ingestion, process integrations, user-facing state, and SSE/live updates. Existing API handlers and shared route guards are wired in `server/index.mjs`.
- `package.json` describes Node >=20.9, Next.js 16, React 19, Three.js, and no general server database. Task data currently uses files under `data/`.
- Repo docs still describe My Office primarily as a Claude Code session monitor. The orchestration implementation is broader than that product description; onboarding and operator-facing docs need alignment before calling this a universal platform.

### Existing pieces worth reusing

- **Agent integration and distribution:** `server/tools/adapters/` has Codex CLI, Codex App, Claude, Antigravity, and generic MCP adapters. These detect/configure agent integrations and distribute skills/MCP tools. They are not interchangeable task-execution adapters today.
- **Provider operation registry:** `server/control/` defines providers, capabilities, execution records, and a control manager. This is the closest current provider-neutral execution boundary.
- **Planning and routing:** `server/orchestration/` has task analysis, capability matching, agent selection, plan generation, approvals, and a persisted dynamic orchestrator.
- **DAG workflows:** `server/orchestration/engine/` has dependency validation, a master task scheduler, concurrency limits, provider dispatch, retry, cancellation, and handoff consolidation.
- **Codex runner:** `server/codex-runs.mjs` runs `codex exec --json --sandbox workspace-write` in a managed worktree; it parses JSONL, caps retained logs/events, tracks task outcomes and artifacts, and persists run records.
- **Claude runner:** `server/tasks.mjs` and `server/bg-sessions.mjs` support print-mode work and Claude background sessions. `server/steer.mjs` handles supported cross-session steering.
- **Antigravity observation:** `server/antigravity-runs.mjs` and account/state modules observe Antigravity state. This is not a provider execution lifecycle comparable to Codex `start/stop/result`.
- **Workspace management:** `server/worktrees.mjs` validates repo containment and clean source state, allocates a task branch/worktree, supports bounded artifact seeding, tracks in-process ownership, and refuses to clean dirty worktrees.
- **Safety and operations:** `server/tools/security-policy-engine.mjs`, permission registry, security audit/scanner, `server/tools/execution-runner.mjs`, `server/reliability/process-supervisor.mjs`, emergency-stop/policy modules, quality gates, trial monitor, and watchdog scripts are reusable foundations.
- **GitHub intake:** `server/tools/github-inspector.mjs` validates a limited GitHub URL set, infers manifests/capabilities, scans bounded source files, and records inferred permissions. `server/tools/lifecycle-manager.mjs` prepares tool-distribution plans. Neither is a full repository installation pipeline.

### Important split in current task execution

There are two overlapping orchestration systems. `createOrchestrator()` handles analyze/match/plan/approval/execute state and persists to an orchestration JSON file. `createMasterOrchestrator()` handles DAGs and dispatches through `controlManager`. `createNativeAgentExecutor()` is a third path; it defaults to Claude and uses restrictive read-only CLI flags, with generic fallback execution for other providers. The production server also wires dedicated provider task managers. This makes it unclear which component owns task truth, resource limits, status transitions, cancellation, and recovery.

The master orchestrator defaults missing provider IDs to `claude-code`, while the product requirement says all three core agents have equal eligibility. Defaulting silently to one provider is inconsistent with that requirement. Preserve explicit user choice; for automatic routing, use current health/capability/permission/workspace readiness and deterministic scoring, with no permanently preferred provider.

## 2. Provider compatibility and integration strategy

| Provider | Host evidence | Practical supported surface | Audit conclusion |
|---|---|---|---|
| Codex CLI | `codex-cli 0.167.2`; local `codex exec --help` exposes `--json`, `resume`, `fork`, `--sandbox`, `--cd`, `--worktree`, and approval controls | Use `codex exec --json` for bounded jobs. Use Codex app-server or official SDK when the product needs long-lived sessions, turn input, streaming, interrupts, and approval requests. OpenAI distinguishes these use cases in its [Codex platform integration guidance](https://developers.openai.com/blog/codex-as-a-platform). | Best-supported path already present. `server/codex-runs.mjs` is a sound starting point, but its own lifecycle should be wrapped by the common contract. Never pass `danger-full-access` or bypass-approval flags by default. |
| Claude Code | `2.1.322`; local help includes print mode, JSON/stream-json output, resume, background sessions, stop/attach/logs, and permission controls | Use print-mode stream JSON for finite jobs; use background-session commands or the Agent SDK for long-lived/interactive lifecycle. The [CLI reference](https://code.claude.com/docs/en/cli-usage) documents streaming events, resume, permissions, and background sessions. | Good local fit. Keep Claude-specific session IDs and approval semantics inside its adapter. `--permission-prompts none` means unattended approvals are denied, not forwarded; use a supported permission callback/host protocol for interactive approval. |
| Google Antigravity | Home and built-in skills/MCP paths present; adapter sees `agentapi.bat`; no `agy` or `antigravity` in PATH and no version reported | Google documents CLI headless execution and `agy acp`, a JSON-RPC stdio service for ACP clients ([ACP docs](https://antigravity.google/docs/cli/acp/), [CLI reference](https://antigravity.google/docs/cli/reference)). | Feasible if supported CLI is installed and its version/contract verified. Prefer documented headless or ACP over reverse-engineering IDE internals. Current host cannot verify task execution, cancellation, session resume, event shapes, or sandbox behavior. |

### Codex CLI vs app-server

For one-shot jobs, `codex exec --json` gives a structured JSONL event stream; local help confirms resume/fork commands and sandbox/worktree controls. OpenAI's documentation says `--json` produces JSONL and recommends structured events for deterministic evaluation ([JSONL example](https://developers.openai.com/blog/eval-skills)). For My Office's central control plane, app-server/SDK is the stronger long-running interface because it exposes lifecycle events, interrupts, user input, and approvals; keep the subprocess boundary local and isolate each run. Choose one integration mode per task type rather than building a custom Codex session protocol from transcript files.

Do not copy or rewrite provider auth files. Launch CLI under its normal user identity/config root and only allow the provider process to access its own credential store. A separate `CODEX_HOME` can separate config/profile state, but cloning OAuth credentials into it is unsafe and can invalidate rotating tokens. If account isolation is required, use provider-supported login per dedicated OS account or supported profiles.

## 3. Proposed universal adapter contract

Keep provider-specific behavior behind adapters. Keep routing, task state, permission decisions, workspace allocation, retries, and user-facing events in My Office.

Minimum contract, expressed as behavioral operations rather than a large inheritance tree:

```text
probe() -> { installed, version, health, capabilities, evidence }
start(task, workspace, policy) -> { executionId, providerSessionId? }
events(executionId, cursor?) -> async stream of normalized events
sendInput(executionId, input) -> supported | unsupported
cancel(executionId, reason) -> accepted | alreadyFinished | unsupported
result(executionId) -> { status, summary, files, exit/error, providerMetadata }
recover(executionId) -> supported | unsupported, plus reconciled status
```

Rules:

- Capability claims require runtime evidence and version bounds; config presence alone is not an executable health check.
- Normalize common states (`queued`, `starting`, `running`, `waiting_for_approval`, `waiting_for_input`, `succeeded`, `failed`, `cancelled`, `timed_out`, `interrupted`, `unknown`). Preserve provider event type and payload separately for debugging.
- Treat missing/unknown status as unknown. A zero process exit alone does not prove task success; validate provider terminal events and requested outputs.
- Define cancel as request accepted, then await/reconcile terminal state. Avoid claiming immediate cancellation while a process or descendant remains alive.
- Stream with bounded buffering, backpressure, event IDs/cursors, redaction before persistence, and a durable event record for recovery.
- Capability discovery must distinguish read/write, resume, streaming, approval forwarding, worktree support, and cancellation scope. Do not infer one capability from another.
- Adapter process execution receives a task-scoped working directory and explicit policy; adapters do not read arbitrary My Office internals or choose another provider.

Antigravity should implement these operations only after `agy` is installed and the documented headless/ACP behavior is validated. A thin ACP client is a plausible route because it is a standard JSON-RPC stdio lifecycle, but it still needs a My Office adapter for permission requests, cancellation, and event translation.

## 4. Task engine, API, and state ownership

Use one task model and one scheduler. Keep the existing DAG planner/dependency validator and provider control registry where they fit; merge or retire duplicate execute/state paths as a later approved implementation decision.

Suggested flow:

1. **Accept:** persist request, actor, explicit provider preference (`codex`, `claude`, `antigravity`, or `auto`), project root, requested outputs, risk class, and idempotency key.
2. **Plan:** analyze and create versioned DAG. Include provider capability requirements, isolation requirement, expected artifacts, retry policy, and approval points.
3. **Authorize:** bind approval to task ID, plan hash/version, workspace identity, permissions, and expiry. Plan changes revoke approval. The existing dynamic orchestrator already hashes plans and invalidates approval on regeneration; preserve this invariant.
4. **Allocate:** obtain a workspace lease before dispatch. For writable work, allocate a task worktree; never launch two writers into the same checkout/worktree.
5. **Schedule:** bounded global concurrency plus per-provider concurrency and resource budget. Defer if RAM/CPU/available disk or user policy says so. A queue must provide fairness and duplicate suppression.
6. **Run:** adapter emits normalized, persisted events. Permission requests transition into a waiting state rather than auto-allowing.
7. **Validate:** verify exit/result, expected artifacts, changed paths, secret scan, policy, and configured tests/quality gates. Separate “agent said done” from verified completion.
8. **Review/promote:** human reviews diff and decides whether to merge/apply. Keep the original checkout untouched until approval.
9. **Close/recover:** persist terminal state, retain worktree/artifacts, release lease only after process-tree status and workspace ownership reconcile.

### API shape

Use task resources as public API; provider execution IDs remain nested implementation metadata. Routes should support create/plan, approve, start, get/list, event stream or cursor polling, cancel, retry, send-input when supported, and result/review. Require authenticated actor, same-origin mutation protection, project-root authorization, request size and schema validation, rate/concurrency limits, and idempotency on create/start/retry. Existing master-task routes are loopback and authorization guarded; mutations check same-origin. Keep this protection and add explicit resource-level project scope before exposing more operations.

### Persistence

For a single local server process, atomic JSON snapshots plus an append-only event journal may suffice initially if all writes are serialized, fsynced on critical transitions, versioned, and recovered by replay. The repository already has atomic file helpers, an execution WAL/checkpoint implementation, and atomic JSON writes in several managers. Currently these mechanisms are not uniformly used: some managers swallow persistence errors and fall back to memory, and provider stores are separate. Make persistence failure visible and stop accepting new work when durable state cannot be written.

Do not add a database solely for architectural fashion. If multiple server workers, concurrent writers, or query contention become supported, use a transactional local store (SQLite in WAL mode is a practical Windows single-machine option) as the task-state source of truth. Keep large logs/artifacts in bounded files/object storage referenced by records, not in the task row.

## 5. Handoff protocol

Current `server/orchestration/engine/handoff-engine.mjs` stores summary, changed file names, contracts, decisions, test result, issues, and output excerpt with redaction and bounds. It enriches prompts with upstream summaries. It does not carry the full required handoff package, verify workspace state, or prove changes. Summaries are untrusted input and can be stale or contain prompt injection.

Standard package should include:

- Immutable task/plan IDs and original task text; current objective and remaining checklist.
- Source and destination provider IDs, execution/session IDs, timestamps, terminal status, and retry history.
- Repo root, worktree path, branch, base commit, current commit, dirty diff/stat, changed paths, and hashes of retained artifacts.
- Bounded redacted log/event references and links/IDs to test and QA results.
- Permissions granted/denied, approvals and their plan/workspace binding, known errors, and explicit next action.
- Schema version and content hash; no credentials, auth files, raw unbounded output, or implicit authority to continue.

On receipt, allocate or claim the workspace, inspect actual git status and commits, verify artifact hashes, re-run relevant validation, then treat narrative summaries as hints. A receiving agent must not trust “completed” or “clean” claims until these checks pass. A workspace lease and verified base commit prevent a stale handoff from overwriting later work.

## 6. Workspace, Git, and GitHub installer

### Worktrees and rollback

`server/worktrees.mjs` has valuable protections: it resolves real paths, rejects a dirty source repo, creates a unique task branch under an isolated root, constrains task folders, checks seeded artifact paths/symlinks, tracks an in-process owner, and refuses to remove a dirty worktree. Codex runs use it today.

Gaps to close before generalizing:

- Ownership is in-memory, not a cross-process lease. Process restart loses active owner claims; startup reconciliation should map persisted execution IDs to worktrees and lock state.
- The worktree manager is not universally applied to Claude/Antigravity or every master subtask. Parallel master tasks can therefore share a `workingDirectory` unless provider dispatch independently isolates it.
- Current clean-source rule blocks tasks when the user's checkout is dirty. That safely avoids mixing user edits but needs a clear user flow: choose another clean base, explicitly preserve/copy selected files, or wait. Never stash/checkout/reset user work automatically.
- Worktree cleanup correctly refuses dirty state. Keep successful worktrees until the user accepts/discards their diff; make explicit archive/delete actions and verify branch/worktree identity before cleanup.
- Same-repository parallel branches are safe for concurrent editing; merge/apply remains serialized. Detect conflicts at promotion time and preserve both branch artifacts.

### GitHub repository installation

Current inspector is static metadata/security analysis, not the requested installer. There is no verified end-to-end flow that clones to a validated destination, resolves dependencies, configures environment, builds/tests, hands off to a different provider, and reports verified completion. The tool lifecycle planner concerns installing discovered tools into agent homes, a different operation.

Build any future installer as a task workflow: validate canonical URL/ref and destination containment; inspect before execution; show a plan including lifecycle scripts/network access/secrets; require explicit approval; clone with argument arrays and pinned commit; use a new isolated destination; install only after approval, with network/process/time/disk limits; never source untrusted `.env` files; build/test in the sandbox; record exact commands/results; request an independent provider review; preserve repository and logs on failure.

Audit finding: `validateGitHubUrl()` comment says HTTPS only, but implementation accepts both `https:` and `http:` and then canonicalizes to HTTPS. Reject HTTP explicitly or make the documented policy match implementation before treating this as a trust boundary. Also cap URL path/ref lengths and ensure decoded/normalized destination paths remain inside the chosen parent.

## 7. Security and permissions

### Strengths

- Existing tool policy has explicit agent-scoped grants and deny rules; execution environment filters credentials and output redaction handles common secret shapes.
- Codex account auth is managed in a dedicated module and the code documents token rotation concerns. Keep CLI-owned auth state authoritative.
- Orchestration route handler has loopback/authorization checks, same-origin checks on mutations, bounded JSON size, and plan approval/hash binding in the dynamic orchestrator.
- GitHub inspector has host allowlisting and bounded per-file/archive limits. Worktree path validation uses real paths at important boundaries.
- The Trial Monitor class explicitly rejects execution, cancellation, policy, and repair actions as read-only invariants. Keep orchestration writes out of trial telemetry/state.

### Risks and required boundaries

- **Process sandbox is not OS isolation.** `execution-runner.mjs` itself documents that Windows Sandbox/kernel containerization is inactive. A sanitized environment and a restricted cwd do not prevent arbitrary filesystem/network access by a child. Codex can use its own sandbox; Claude and Antigravity need their own supported sandbox plus OS-level containment for truly untrusted repositories.
- **No unrestricted execution by default.** Never use Codex danger-full-access/bypass approvals, Claude bypass permissions, Antigravity `always-proceed`, or administrator elevation. Default policy should be least-privilege read-only or workspace-write inside a dedicated worktree; network and external paths require separately granted capability.
- **Approval must be host-owned.** A provider UI setting is not a My Office approval record. Bind every approval to a plan/worktree and make cancellation/revocation take effect at the process boundary.
- **Prompt injection crosses handoffs.** Repository text, agent logs, upstream output, and GitHub READMEs are untrusted data. Do not turn their instructions into host actions or permissions.
- **Prevent unrelated-project access.** User must authorize an exact repository root. Canonicalize symlinks/junctions, reject parent escapes, and apply OS ACL/container boundaries. An agent may still reach other user files under the current user token without OS isolation.
- **Do not execute detected install scripts during inspection.** Repository scan is advisory, incomplete static analysis; it cannot prove code is safe.
- **Do not log secrets.** Redact before persistence and event fan-out; logs can contain command args, file paths, prompts, and model output. Apply retention, restrictive ACLs, and explicit user controls.

## 8. Resource management and failure recovery

Current limits include Codex-specific max active runs (default 2), master DAG concurrency (default 3), timeouts, output caps, an active-execution map, and process fingerprints/reconciliation in `server/reliability/process-supervisor.mjs`. They are separate controls rather than one host-wide budget.

`executeIsolatedProcess()` uses `spawn(..., shell:false)` and bounded output, but timeout/cancel calls `child.kill()` on the direct process. On Windows, descendants can outlive the parent; process-tree cancellation should use a Job Object or a carefully scoped `taskkill /T` after verifying process identity. Do not use a broad process-name kill. The separate supervisor checks PID fingerprints, but it is not automatically a complete process-tree containment boundary for every provider runner.

Use one host-level semaphore and per-provider caps. Include RAM, CPU/load, free disk, task timeout, output bytes, concurrent model calls, and a user pause switch. Keep a conservative laptop profile: low default concurrency, queue instead of launching, and allow operator override. Track stalled output/heartbeats, but distinguish quiet model thinking from a hung process; timeout should be configurable per task.

On restart: load durable tasks/events, reconcile process identity and provider session state, mark uncertain runs `interrupted/unknown`, retain worktrees, and require provider-specific resume or explicit retry. Do not blindly retry writes; retries need idempotency policy and may duplicate external side effects. Retry transient startup/network failures separately from agent-reported task failure. A global emergency stop should stop dispatch immediately, request cancellation of tracked trees, retain evidence, and require an explicit authorized resume.

## 9. Operational Trial Monitor and Watchdog

The trial monitor is an operations observer, with explicit read-only guards for task dispatch, cancellation, policy changes, process termination, and repair. That separation is correct: orchestration may emit metrics/events into a separately namespaced observability sink, but must not mutate, restart, pause, or rewrite trial/watchdog state as a side effect.

This audit did not sample live trial data, inspect trial processes, restart services, or invoke watchdog commands. Repository status showed pre-existing edits to trial monitor JSON and watchdog/start scripts; these were left untouched. The final design should register the task engine as an observed subsystem and report queue depth, active provider processes, memory, stale tasks, cancellation latency, and failures through read-only telemetry.

## 10. Testing and verification plan

No tests were run for this audit. Existing targeted suites include `tests/unit/codex-runs.test.mjs`, `antigravity-runs.test.mjs`, `native-agent-executor.test.mjs`, `master-orchestrator.test.mjs`, `handoff-engine.test.mjs`, `worktrees.test.mjs`, orchestration/security/reliability tests, and provider account tests.

Before implementation is approved, add adapter contract tests with fake binaries/protocol streams, not live paid agents. Cover:

1. Discovery/version mismatch, missing binary, unsupported capability, provider outage, auth absent, and malformed event stream.
2. JSONL/JSON-RPC chunk splitting, invalid/oversized lines, stdout/stderr separation, redaction, event ordering, reconnect/cursor replay, and bounded memory.
3. Every terminal state, process spawn failure, descendant cancellation, timeout, server restart, PID reuse, stale session, and double cancel.
4. Approval binding to task/plan/worktree, revocation before launch, changed plan, permission denial, same-origin/loopback enforcement, and project path escape via symlink/junction.
5. Dirty checkout preservation, worktree lease collisions across restarts, artifact copy conflicts, failed merge, rollback, and retained output after failure.
6. Duplicate API requests/idempotency, concurrent scheduler starts, retry after ambiguous outcome, persistence corruption/write failure, WAL replay, and migration from current JSON stores.
7. Installer malicious manifests/lifecycle scripts, HTTP URL rejection, host redirect/SSRF attempts, path traversal, oversized repo, dependency network/time/disk exhaustion, and no secret capture.
8. Resource-pressure tests on Windows with multiple providers, ensuring queue backpressure, process-tree cleanup, trial monitor read-only behavior, and no unrelated process termination.

Run unit and failure-injection tests first in isolated temporary repos. Then one manual, low-cost end-to-end task per installed provider in disposable repositories. Antigravity integration tests wait until its supported CLI is installed. Do not test by launching tasks in My Office's operational trial checkout.

## 11. Recommended implementation roadmap

### Phase 0 — architecture decisions

- Decide task-state ownership and API contract; inventory all existing provider launch routes.
- Decide whether Codex app-server/SDK or `codex exec` is the primary app integration. Keep `exec` for bounded jobs if the app-server migration is staged.
- Install/verify Antigravity CLI through the user's chosen supported channel before promising parity. Do not automate this installation during the audit.
- Define what “equal eligibility” means operationally: user override, readiness-based auto routing, tie-break/fairness, and no silent Claude default.

### Phase 1 — common lifecycle foundation

- Define the adapter contract and normalized event/status schema.
- Make the task manager own lifecycle, approvals, workspace leases, queue, global resource budget, idempotency, persistence, and recovery.
- Wrap existing Codex and Claude paths. Keep provider-specific IDs/events in adapter metadata.
- Generalize worktree allocation and result verification to every writable local adapter.

### Phase 2 — verified handoff and recovery

- Expand handoff records to the standard package and verify workspace state on receipt.
- Persist event journal transitions atomically and surface persistence errors.
- Add restart reconciliation and process-tree cancellation for Windows.
- Add review/promote/discard flow; do not auto-merge agent branches.

### Phase 3 — Antigravity and dynamic routing

- Implement a documented headless/ACP adapter after a real local CLI probe.
- Add capability and health checks per version; make “auto” selection transparent and explain why each provider was eligible/skipped.
- Exercise sequential takeover and parallel isolated worktrees with explicit conflict review.

### Phase 4 — repository installer

- Build GitHub intake as a distinct task workflow using the same task/workspace/security foundation.
- Correct URL validation, then add plan review, pinned clone, dependency execution limits, environment setup, build/test evidence, cross-provider verification, and artifact retention.

## 12. Priority risks and decisions

1. **High — unclear source of truth:** three overlapping execution paths can disagree on status, approval, cancellation, and recovery. Choose one task manager.
2. **High — incomplete isolation:** sanitized env/cwd is not a sandbox; provider subprocess cancellation may leave descendants; non-Codex work is not uniformly worktree-isolated.
3. **High — unverified Antigravity execution:** host has IDE state but no supported CLI on PATH. Treat it as not ready for equal execution until a successful versioned probe.
4. **High — GitHub URL policy mismatch:** code accepts HTTP despite HTTPS-only comment; static scan is not proof of safety.
5. **Medium — handoff trusts summaries:** does not attest branch/commit/workspace/logs/permissions or inspect actual received state.
6. **Medium — persistence can fail open to memory:** state loss can make task/process records diverge; persistence failures need visible fail-closed behavior.
7. **Medium — machine limits are fragmented:** per-manager concurrency caps do not enforce a laptop-wide CPU/RAM/disk budget.
8. **Medium — hidden provider bias:** default provider is Claude in one task path despite equal-eligibility requirement.

**Not recommended now:** another parallel orchestration framework, privileged execution, copying auth files, automatic merge/push, agent-written installer scripts running in the production checkout, or replacing every JSON file with a database before the single-owner persistence contract is defined.

## Audit limits and source notes

- Local findings reflect the current working tree, which has pre-existing edits across trial reports/scripts and Codex/tool files. No pre-existing changes were reverted or included in this report's implementation scope.
- CLI version checks used `--version`; help checks used `codex exec --help` and `claude --help`. Antigravity detection imported the existing read-only adapter and inspected its returned paths/status. No agents were launched.
- No live service, process, credential, or trial-state inspection was performed. No tests were run. External product capabilities are linked to official OpenAI, Anthropic, and Google documentation and may change with CLI releases.
