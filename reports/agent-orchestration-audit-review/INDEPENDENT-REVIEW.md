# Independent Review: My Office Universal Agent Orchestration Audit

**Review date:** 2026-11-14  
**Scope:** Independent read-only assessment of `reports/agent-orchestration-audit/ARCHITECTURE-AUDIT.md`, relevant orchestration/provider/workspace/reliability code, and current official provider/platform documentation. No source, config, service, Operational Trial, OmniRoute, XUONGPHIM, or AI Video Tool changes were made. No tests or agents were run.

## 1. Executive assessment

Codex identified real risks: split task ownership, non-uniform worktree use, incomplete process-tree cancellation, weak handoff evidence, and the absence of a safe arbitrary-repository installer. Its proposed direction is mostly sound, but two corrections matter before implementation:

1. The repository has more than the two orchestration paths named in the audit. `server/workflows.mjs` is a production-wired DAG scheduler, with a scheduler lock, durable dispatch claims, retry, cancellation, event history, and restart reconciliation. `server/index.mjs` also wires the dynamic orchestrator, master orchestrator, provider control manager, task aggregator, and this workflow engine. Consolidate **task ownership and lifecycle**, not all specialized modules into one new class.
2. Antigravity ACP is not the best default for the first task runner. Current Google docs describe a simpler headless CLI with JSON/NDJSON output, session IDs, streaming input, timeout, and sandbox flags. Use that for bounded jobs if/when the CLI is installed; use ACP where its editor-style interactive protocol is needed.

**Overall verdict:** **AGREE WITH MODIFICATIONS.** Keep My Office as scheduler and policy owner. Incrementally make the existing workflow engine's task record the canonical executable work item, route it through provider adapters, and preserve planner, DAG, control, QA, activity, and autonomy modules where they have distinct jobs. Do not start by implementing a replacement queue or broad database migration.

On this Windows host, the previous report's evidence still limits Antigravity parity: `agy` was not found on PATH; the existing adapter only saw Antigravity IDE state and a private `agentapi.bat`. Product documentation establishes feasibility, not local installation/version or safe execution.

## 2. Point-by-point critique

### 2.1 Consolidate three paths into one Task Manager

**AGREE WITH MODIFICATIONS**

There should be one authoritative lifecycle and durable execution identity. There should not be one monolithic Task Manager that absorbs every planner, DAG engine, UI aggregator, provider process manager, QA gate, and autonomy policy.

Codex's path count and choice of migration base need more precision:

- `server/workflows.mjs` is the directly wired workflow scheduler. It validates DAGs, persists workflow/task state, serializes scheduling with an exclusive lock file, persists a task claim before dispatch, dispatches Claude/Codex, supports retry/cancel, receives provider state changes, and marks active work interrupted on load. Its `PROVIDERS` set currently contains only `claude` and `codex-cli`.
- `server/orchestration/orchestrator.mjs` owns another task record and plan/approval state. It calls its own executor directly; the injected `workflowEngine` is explicitly unused (`void workflowEngine`). It is mounted at `/api/orchestration`.
- `server/orchestration/engine/master-orchestrator.mjs` owns master tasks and handoffs and delegates subtask execution through `controlManager`. Its records are separately persisted.
- `server/control/control-manager.mjs` dispatches directly to existing Claude/Codex runners, then makes an execution record. Its provider registry names more operations/providers than `dispatchTask` can currently execute; non-Claude/non-Codex dispatch returns unsupported.
- `server/tasks.mjs` and `server/codex-runs.mjs` are provider-specific execution/session managers, not just duplicate schedulers. `taskAggregator` is mainly a shared activity/status view and should not become lifecycle authority.
- `server/autonomous/` contains separate autonomy levels, emergency stop, policy, and recovery budgets. Reuse policy concepts; keep those controls independent of basic DAG scheduling unless an approved design explicitly integrates their state transitions.

The simplest safe direction is one canonical workflow/task state owner, likely extending `createWorkflows()` because it is already wired to live provider dispatch and tracks attempts/worktrees. Preserve dynamic planning and master decomposition as producers of canonical workflow records, not as independent execution state machines. Migrate behind APIs gradually, with compatibility reads until callers move. If future evidence shows `createWorkflows()` cannot host approval or plan binding cleanly, extract its scheduler core rather than replacing it wholesale.

Do not confuse an orchestrator's *task plan* with an execution lifecycle. The planner may remain a separate service; only one component should own queue state, dispatch claims, attempts, terminal status, cancellation outcome, and recovery.

### 2.2 Codex app-server/SDK or `codex exec`?

**AGREE WITH MODIFICATIONS**

Use existing `codex exec --json` as the initial My Office task adapter. It is already integrated in `server/codex-runs.mjs`, provides parseable events, and has a bounded job model. Avoid a migration until a concrete product requirement needs live input or app-server approval callbacks.

The report groups “app-server/SDK” too loosely. They are separate integration choices. OpenAI's current guidance distinguishes `codex exec` for bounded script/CI jobs, the SDK for programmatic session workflows, and app-server for embedding persistent conversations, event streaming, interrupts, tools, and approval handling ([OpenAI Codex integration guidance](https://developers.openai.com/blog/codex-as-a-platform)). Choose the smallest surface that supports the feature:

- **Now:** keep the local CLI runner and fix lifecycle gaps through the common adapter boundary.
- **Later, interactive Codex threads:** evaluate app-server first if My Office must start/resume threads, stream events, handle approvals, or interrupt turns. Pin and contract-test the protocol version.
- **SDK:** use only after confirming its maintained public API, process ownership, auth compatibility, and Windows support meet the same requirements. Do not treat “SDK” as synonymous with app-server or assume it removes subprocess supervision.

Keep user-native Codex authentication. The report's caution against copying rotating auth files is correct. Sandbox mode must be explicit in each task record; a provider-reported sandbox setting is not proof that Windows OS isolation exists.

### 2.3 Claude CLI or Agent SDK?

**AGREE WITH MODIFICATIONS**

Keep Claude CLI as the first adapter because My Office already uses `claude -p` and background-session paths, and users may expect Claude Code's own sign-in/settings. Claude's CLI supports stream JSON, resume, background sessions, permission settings, and explicit non-interactive handling ([Claude Code CLI reference](https://code.claude.com/docs/en/cli-usage)).

Use the Claude Agent SDK only if My Office deliberately wants to own a programmatic Claude agent loop, tool definitions, and session handling. Anthropic positions Agent SDK as a higher-level agent runtime, distinct from its general Messages API client SDK ([Anthropic SDK overview](https://platform.claude.com/docs/en/cli-sdks-libraries/overview)). The SDK runs in a process My Office operates and bundles/drives the Claude Code runtime; current official examples use Anthropic API credentials and can have different billing/auth expectations from a user's Claude Code subscription ([Agent SDK hosting guide](https://platform.claude.com/cookbook/claude-agent-sdk-07-hosting-the-agent)). Confirm the user's entitlement and auth route before recommending an SDK migration.

The audit is right to distinguish permission denial from an approval round trip. `--permission-prompts none` prevents a blocked non-interactive run from awaiting a user. A normalized adapter must report `waiting_for_approval` only when a real callback path exists; otherwise record a denied tool request and continue/finish according to Claude's actual status.

### 2.4 Is Antigravity ACP the best route?

**DISAGREE** with ACP as the default; **AGREE** that it is a supported option.

Google's current docs describe Antigravity headless mode with `-p`, `--output-format json|stream-json`, session conversation IDs, multi-turn stream input, `--print-timeout`, a sandbox flag, and explicit terminal status values ([headless mode](https://antigravity.google/docs/cli/headless/)). That is a closer first fit for workflow tasks than ACP, which is documented as an editor-facing JSON-RPC subprocess protocol ([ACP guide](https://antigravity.google/docs/cli/acp/)).

Recommended order:

1. Install/verify a supported `agy` version through the user's approved channel; test version, login, sandbox availability, event schema, terminal states, and cancellation in a disposable repo.
2. Implement a bounded headless adapter first. Treat permission soft-denials carefully: Google documents that a denied action may leave the run exiting successfully, so exit code `0` alone cannot mean task success.
3. Add ACP only if My Office needs a persistent interactive session, permission negotiation, or ACP client interoperability not covered by the headless interface.

The report's caution about the local private `agentapi.bat` is sound. Do not infer supported automation from an IDE's internal files.

### 2.5 Are handoff and workspace isolation sufficient?

**AGREE WITH MODIFICATIONS**

The core mechanism is right: one writable task per worktree, an immutable base reference, bounded evidence, and receiving-side inspection. Codex's proposed package is too broad to treat as a single AI prompt payload. Split it into:

- **Canonical handoff record:** task/attempt IDs, provider IDs, status, workspace lease ID, repository/worktree identity, base and current commit, changed path list, artifact/test event references, approval scope, and error state.
- **Agent briefing:** concise objective, completed/remaining work, known caveats, and next instruction. This is untrusted narrative, not authoritative state.

Use hashes for retained artifacts and immutable event IDs; do not store duplicate raw logs or repeat the entire original task in every handoff. The task record already owns the original request. Receiver checks must re-read the worktree's actual branch, status, commits, and required artifacts before continuing.

Specific gap: `server/worktrees.mjs` gives in-process ownership, and `server/workflows.mjs` gives a scheduler-wide lock for one workflow store. The latter is better protection than Codex's audit acknowledged, but it is not a general per-worktree lease across all execution paths. `server/tasks.mjs` can still run Claude in the supplied directory; the workflow dispatcher must prove every provider run gets a distinct safe workspace before parallel writes are enabled. Source checkout cleanliness and user edits require an explicit path: do not stash, reset, or silently omit those edits.

Git worktrees isolate tracked branch content, not host resources or all mutable state. Agents can still collide through shared caches, package managers, global config, ports, databases, and external services. The task contract needs conflict classes and serialization for those resources, or a stronger disposable sandbox.

### 2.6 Are persistence and restart recovery reliable?

**AGREE WITH MODIFICATIONS**

The proposed crash-recovery principles are right; the wording that JSON snapshots plus an append-only journal “may suffice” needs an explicit deployment assumption and durability proof. There is already an execution WAL/checkpoint subsystem, but most task managers do not share it. `createWorkflows()` persists a versioned JSON snapshot and scheduler lock, and its loader marks active tasks interrupted; `master-orchestrator.mjs` and `control-manager.mjs` keep their own JSON stores and silently retain memory state if persistence fails. There is no exactly-once dispatch guarantee across a crash between launching a provider process and recording its returned run ID.

For the supported single-server process, the simplest interim model is: one canonical store; serialized transitions; atomic replacement; explicit write failure; scheduler lock; durable claim before spawn; and startup reconciliation to provider/worktree. An append-only event journal can follow if the existing WAL contracts integrate cleanly. Do not add a second journal solely to the new design, and do not claim durability without checking fsync and Windows rename behavior.

If multiple My Office server processes, background workers, or independent writers are in scope, SQLite transactions with uniqueness/idempotency constraints are a cleaner single-machine state boundary than hand-rolling JSON locking across stores. Decide that deployment constraint first. Neither JSON nor SQLite makes external side effects exactly once; dispatch needs an idempotency token and ambiguous-start reconciliation. On restart, preserve unknown worktrees and mark state uncertain until provider process/session and Git state are reconciled. Never automatically retry an ambiguous write.

### 2.7 Are Windows process-tree cancellation recommendations correct?

**AGREE**

`child.kill()` targets the direct child and does not provide reliable descendant cleanup. A Windows Job Object assigned at process creation is the stronger mechanism for accounting and terminating the complete contained tree. Microsoft documents `TerminateJobObject` and the `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` behavior for the associated processes ([Windows Job Objects](https://learn.microsoft.com/en-US/windows/win32/procthread/job-objects)).

Implementation detail matters: Node's standard `child_process` API does not itself expose Job Object assignment. A small native helper or vetted existing Windows process-management library may be needed; avoid a new dependency until this gap is proven. Assign the process before it can spawn descendants (typically create suspended, assign, then resume) and define behavior if assignment fails. `taskkill /T /F` is a pragmatic fallback, but has a PID reuse/race window and must be limited to a verified process tree. The current supervisor's PID fingerprint is useful defense but does not turn PID-based tree termination into an atomic job boundary. Never kill by process name.

Use graceful provider cancellation first; then Job Object termination after a bounded grace period. Persist `cancel_requested`, `cancel_confirmed`, and `descendants_reconciled` separately.

### 2.8 Are security boundaries sufficient for arbitrary GitHub installs?

**AGREE WITH MODIFICATIONS**

Codex correctly says source scanning is advisory and calls out URL validation mismatch. The proposed installer steps remain unsafe if “sandbox” means only a Git worktree, sanitized environment, or the provider's `workspace-write` setting. Arbitrary lifecycle scripts execute native code as the current Windows user and can read reachable files, use user credential helpers, contact the network, persist processes, or modify outside the worktree.

For untrusted repositories, require a disposable OS boundary: Windows Sandbox/VM or a correctly configured container with only the task checkout mounted, no home/profile/SSH/Cloud credentials, no host process access, restricted outbound network, CPU/RAM/disk/time limits, and teardown after artifact export. If that cannot be provided, support clone and static review only; do not run dependency install/build scripts automatically. The earlier report notes process isolation is inactive, so its stated laptop-safe arbitrary installer is not yet implementable on the current execution runner.

Add installer-specific controls:

- Canonicalize and allowlist GitHub URLs; reject HTTP at ingress (the code currently accepts it despite the HTTPS-only comment); do not blindly follow redirects or submodules to arbitrary hosts.
- Pin a commit and record submodules/LFS sources. Disable submodules by default until separately reviewed.
- Make clone, dependency install, environment setup, build, and tests distinct approved stages. Static scan cannot certify a plan safe.
- Never import `.env`, npm config, shell profiles, or repository instructions as host configuration. Use synthetic env and task-scoped credentials only when a user authorizes a specific need.
- Require separate approval for network access, package lifecycle scripts, writing outside the disposable mount, deployment, publishing, and credential use.
- Treat model-provider data egress as part of the trust boundary: repository code and prompts may be sent to whichever model service runs the selected agent.

### 2.9 Important existing components overlooked?

**DISAGREE** with the audit's completeness; several components change the recommended migration base.

- **`server/workflows.mjs`:** the most important omission. It is an actual scheduler already wired into workflow routes and snapshots; it persists dispatch claims, uses a scheduler lock, tracks attempts/events, and reconciles active tasks as interrupted on startup. This should be evaluated as the incremental canonical lifecycle candidate.
- **`server/control/`:** not only a capability registry; `control-manager.mjs` creates execution/session records and syncs with `taskAggregator`. It is a provider control plane candidate, although actual task dispatch presently only handles Claude and Codex.
- **`taskAggregator` / `src/shared/task-aggregator.js`:** shared activity/history visibility. Keep it a projection, not another execution database.
- **`server/autonomous/`:** autonomy-level definitions, policy engine, emergency-stop manager, recovery budgets, and invariant rules. These safety concepts matter for dynamic autonomy and retry; they should not be collapsed into simple workflow state.
- **`server/orchestration/qa/`:** evidence collector, quality gates, and review engine are post-execution validation components. The audit mentions QA gates generally but should map their ownership into the proposed pipeline.
- **Installed/observed versus callable provider capability:** `CAPABILITY_OPERATIONS` names Antigravity start/resume/cancel-like operations, but `controlManager.dispatchTask()` currently only executes Claude/Codex. Reported capability must be computed from actual adapter implementation and verification, not base definitions.
- **Resource and OS adapters:** `server/platform/` already abstracts Windows/Linux/macOS. Resource budgeting should reuse those measurements, with safe Windows-specific process controls; do not assume Mac-only metrics.

Also, the audit calls the route guards loopback/authorization protections but does not assess their role under a local web threat model. Keep same-origin and auth checks, but project path allowlists, user confirmation of path selection, CSRF hardening, and strict URL/body schemas are still required because localhost is reachable by other local processes and potentially browser-origin attacks if guards regress.

### 2.10 Simpler or more reliable alternatives

**AGREE WITH MODIFICATIONS**

The report appropriately rejects a new orchestration framework and immediate database migration. The simplest complete change is narrower:

1. Keep `createWorkflows()` as the existing scheduler and canonical task/attempt state candidate.
2. Define one small provider runner interface around current `codexRuns` and Claude task/background mechanisms. Add Antigravity only after local CLI verification.
3. Have planning and master-task APIs compile into workflow records, while preserving plan/approval metadata in one referenced plan object. Retire duplicate execution records only after migration/compatibility checks.
4. Use one workspace allocator for all writable local runners and make “no safe workspace” a dispatch denial.
5. Leave task aggregation, live session observation, QA, autonomy policy, and provider-specific session stores as separate projections/services with explicit ownership.

This avoids both extremes: keeping multiple task truth sources indefinitely and rewriting every existing subsystem into a universal engine. Defer a generic queue abstraction, plugin discovery framework, custom agent protocol, and SQLite until required deployment behavior proves the need.

## 3. Recommended unified architecture

```text
HTTP/UI/API
    |
    v
Planner + approval policy ----> canonical plan/version
    |                                  |
    +---------------------> Workflow / Task Scheduler (single lifecycle owner)
                                      |
                              workspace lease + budget
                                      |
                           provider adapter contract
                           /          |          \
                    Codex runner  Claude runner  Antigravity runner
                           \          |          /
                          normalized events/results
                                      |
                    verification + QA + human review
                                      |
                    task projection/activity/SSE
```

Ownership rules:

- Scheduler owns task/attempt states, DAG dependencies, idempotency keys, dispatch claims, resource slots, retry policy, cancel intent, and recovery.
- Planner owns plan generation only. Approvals bind to plan version/hash, permissions, workspace lease, and expiry; edits invalidate approval.
- Adapters own provider command/protocol, auth invocation, session IDs, raw event translation, and provider-specific cancel/resume semantics.
- Workspace service owns canonical paths, lease, branch/worktree creation, artifact seeding, diff verification, and retention. It does not merge automatically.
- QA owns evidence/results and review findings; task state references QA status but does not forge test results from agent text.
- Activity/session aggregation is a read model. It must not write task lifecycle state.
- Autonomy policy and emergency stop gate dispatch/actions. Trial monitor and Watchdog remain read-only observers.

## 4. Adapter recommendations

| Agent | Initial integration | Upgrade path | Gate before claiming parity |
|---|---|---|---|
| Codex | Existing `codex exec --json` runner | App-server for persistent threads, user input, approval callbacks, and interrupt. SDK only if it provides materially simpler supported lifecycle than direct app-server/CLI. | Test JSONL schema/version, sandbox mode on Windows, auth isolation, resume after process exit, and cancellation. |
| Claude Code | Existing CLI print/background managers behind one adapter | Agent SDK if My Office intentionally takes ownership of tools/session loop and API credential/billing model is accepted. | Test supported CLI flags, permission event behavior, CLI/session state isolation, API/subscription auth assumptions, and process-tree cancellation. |
| Antigravity | Documented headless CLI `agy -p --output-format stream-json` for bounded work | ACP for interactive JSON-RPC/editor-like lifecycle and approval exchange | Install supported CLI; verify exact version, permissions, sandbox availability, soft-denial statuses, streaming, resume, cancel, and no IDE-private API dependence. |

Do not require identical capabilities across adapters. Expose capability flags such as `resume_session`, `send_input`, `approval_callback`, `stream_events`, `sandbox_kind`, and `cancel_scope`. Route based on required capability and health evidence. User-selected provider must either run or fail with the exact unsupported reason; `auto` should explain eligibility and selection.

## 5. Task, handoff, and workspace design

Canonical task state should include:

- `taskId`, `workflowId`, `attemptId`, actor, request reference, provider selection (`user-selected` or `auto`), project ID, idempotency key.
- Plan version/hash and approval scope; required/granted/denied capabilities.
- State timestamps and transition event sequence; provider execution/session ID; cancel request/confirmation.
- Workspace lease ID, canonical repo/worktree path, branch, base commit, current result commit, changed paths.
- Expected output/verification policy, test/QA references, error class, retry eligibility, and retained artifact references.

Use a durable dispatch claim before process start. If the server crashes after spawn but before recording provider ID, reconcile by tracked PID/job object and provider session listing; otherwise mark `unknown` and retain the worktree. Never automatically repeat a write task with an ambiguous outcome.

Handoff should point at canonical state and include a short agent briefing. On every handoff, verify commit/worktree/diff and approvals, then resume or fork the provider session according to that provider's supported API. Session continuation is optional; worktree state is mandatory.

Workspace policy:

- Read-only tasks may share a verified immutable checkout/snapshot.
- Every write task receives a separate worktree/sandbox and lease.
- Shared mutable services, ports, local databases, and caches need explicit lease classes or isolation.
- Preserve dirty user changes. Ask the user to select a clean base or explicitly seed chosen files; never stash/reset to make automation convenient.
- Keep failed and successful diffs until accepted/discarded. Promotion is reviewable, serialized, and conflict-checked.

## 6. Implementation priorities

1. **Map and choose lifecycle owner:** compare `workflows.mjs`, dynamic orchestrator, master orchestrator, control manager, and task runner responsibilities; publish a state ownership matrix before code changes.
2. **Fix false capability claims:** separate installed/configured/observed/verified/executable for every provider. Mark Antigravity start unavailable until a real adapter probe succeeds.
3. **Strengthen current workflow path:** route every writable provider task through shared workspace allocation; enforce project-root boundaries; persist failure visibly; test scheduler lock and restart reconciliation.
4. **Define adapter contract minimally:** probe, start, event updates, cancel, result, and optional resume/input. Keep provider capability differences explicit.
5. **Windows process containment:** prototype Job Object assignment/termination before increasing concurrent agent execution. Validate descendants and failure-to-assign behavior in a disposable process harness.
6. **Unify plan and execution identity:** make planner and master workflows reference canonical workflow/task IDs; no duplicate status authority. Migrate APIs in compatible steps.
7. **Handoff/review:** use verified Git evidence and the existing QA/review engines; add explicit promote/discard flow.
8. **Arbitrary repository execution:** block automated install/build until an actual Windows sandbox/VM boundary exists and credentials/network are constrained. Then add distinct staged approvals and limits.
9. **Capacity policy:** one global concurrency budget, with conservative defaults and provider caps. Add adaptive RAM/CPU/disk admission only using existing machine metrics and measured thresholds.
10. **Durability decision:** document single-server vs multi-worker deployment. Keep atomic JSON/locking only if failure injection demonstrates recovery; otherwise use SQLite as one canonical store before adding workers.

## 7. Risks and unresolved decisions

- Does “equal eligibility” mean every task can select each agent, or must all agents support every task type? The latter is neither feasible nor necessary; capability-aware eligibility is the better contract.
- Is My Office a strictly single-server local desktop app, or may it run multiple server/workers? This determines persistence and locking design.
- Does product need My Office-managed approval round trips, or is provider-side allow/deny sufficient? Each provider supports different interaction surfaces.
- Will Claude Code subscription auth be used for background tasks, or will an API key/Agent SDK be an accepted separate billing model?
- What supported Antigravity version and account tier are available? Headless sandbox and auto-approval features can vary by version/account.
- Can a native helper or approved dependency be used for Windows Job Objects? Node core has no direct Job Object API.
- Can the product provide Windows Sandbox/VM/container isolation without disrupting performance or the operational trial? If not, arbitrary untrusted installation must remain out of scope.
- What resource budget preserves laptop responsiveness? Existing per-manager concurrency caps are not measurements or a host-wide budget.
- How long should task prompts, provider logs, worktrees, branch diffs, and artifacts remain on disk, and who may read them?
- How are workflow, orchestration, control, and task JSON records migrated without losing in-flight or historical tasks?

## 8. Classification summary

1. One authoritative Task Manager: **AGREE WITH MODIFICATIONS** — unify lifecycle ownership, not every subsystem.
2. Codex app-server/SDK vs exec: **AGREE WITH MODIFICATIONS** — keep existing `codex exec --json` initially; app-server when product requires live conversations/approval callbacks.
3. Claude CLI vs Agent SDK: **AGREE WITH MODIFICATIONS** — retain CLI first; SDK only with accepted API auth/billing and explicit loop ownership.
4. Antigravity ACP: **DISAGREE** as default — headless CLI is simpler for bounded tasks; ACP remains an interactive option.
5. Handoff/workspace: **AGREE WITH MODIFICATIONS** — canonical metadata plus short untrusted briefing; all write tasks need leases and isolated workspace.
6. Persistence/recovery: **AGREE WITH MODIFICATIONS** — require deployment scope and durability tests; unresolved dispatch must become `unknown`, never auto-retry.
7. Windows process-tree cancellation: **AGREE** — Job Objects are preferred; `taskkill /T` is fallback only.
8. Arbitrary GitHub security: **AGREE WITH MODIFICATIONS** — worktree and sanitized env are insufficient; OS-level disposable isolation is prerequisite to execution.
9. Existing components: **DISAGREE** with completeness — `server/workflows.mjs` is a key omitted production scheduler; autonomy, QA, control, activity, and resource adapters affect the design.
10. Simpler alternative: **AGREE WITH MODIFICATIONS** — incrementally elevate existing workflow scheduler; avoid both permanent duplicate state and wholesale rewrite.

## Sources and review limits

- Local code inspected: `server/workflows.mjs`, `server/index.mjs`, `server/orchestration/orchestrator.mjs`, `server/orchestration/engine/master-orchestrator.mjs`, `server/orchestration/engine/handoff-engine.mjs`, `server/control/control-manager.mjs`, `server/control/capability-registry.mjs`, provider runners/adapters, `server/worktrees.mjs`, process/reliability modules, autonomy/QA modules, and relevant test names. The working tree contains pre-existing edits; this report describes the reviewed state and does not attribute those edits to this review.
- Official references: [OpenAI Codex integration guidance](https://developers.openai.com/blog/codex-as-a-platform), [Claude Code CLI](https://code.claude.com/docs/en/cli-usage), [Anthropic SDK overview](https://platform.claude.com/docs/en/cli-sdks-libraries/overview), [Claude Agent SDK hosting](https://platform.claude.com/cookbook/claude-agent-sdk-07-hosting-the-agent), [Antigravity headless mode](https://antigravity.google/docs/cli/headless/), [Antigravity ACP](https://antigravity.google/docs/cli/acp/), and [Microsoft Windows Job Objects](https://learn.microsoft.com/en-US/windows/win32/procthread/job-objects).
- No tests, live service/process checks, CLI launches, credentials reads, repository clones, or provider tasks were performed. Documentation describes supported product surfaces, not proof that those tools are installed or available to this host/account.
