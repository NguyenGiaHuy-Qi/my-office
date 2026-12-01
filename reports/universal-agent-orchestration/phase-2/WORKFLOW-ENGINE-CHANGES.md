# Phase 2 — Workflow Engine Consolidation Report

## 1. Architectural Analysis: The 7 Existing Flows

Prior to Phase 2, the codebase contained fragmented execution paths:
1. **`server/tasks.mjs`**: Legacy Claude tasks runner (`tasks.start`, `tasks.stop`) using `claude -p`.
2. **`server/codex-runs.mjs`**: Dedicated OpenAI Codex CLI runner (`codexRuns.start`, `codexRuns.stop`) using `codex exec`.
3. **`server/workflows.mjs`**: Foundational DAG workflow engine (`createWorkflows`) with priority queueing, dependency cycle detection, retry policies, lock leases, atomic persistence, and event journaling.
4. **`server/orchestration/orchestrator.mjs`**: Dynamic Task Orchestrator (TaskAnalyzer -> CapabilityMatcher -> AgentSelector -> PlanGenerator -> ApprovalGate -> Step execution).
5. **`server/control/control-manager.mjs`**: Agent Control Center session and execution dispatcher.
6. **`server/orchestration/engine/master-orchestrator.mjs`**: Multi-agent master task coordinator with subtasks and quality gates.
7. **`server/autonomous/`**: Autonomous Operations Platform (Emergency stop, security guard, recovery budget).

## 2. Investigation of `void workflowEngine` & Structural Relationship

In `server/orchestration/orchestrator.mjs`:
```javascript
export function createOrchestrator({
  ...
  workflowEngine = null,
  ...
}) {
  void auditLogger;
  void workflowEngine;
```
* **Why `void workflowEngine` existed:** In Phase 6/8, `createOrchestrator` was instantiated in `server/index.mjs` with `workflowEngine` passed in, but the developer implemented an in-memory loop calling `nativeAgentExecutor` and placed `void workflowEngine` as a placeholder for future underlying engine binding.
* **Consolidation Solution:** Rather than building an 8th scheduler from scratch, `server/workflows.mjs` has been consolidated as the universal workflow execution core.

## 3. Enhancements Implemented in `server/workflows.mjs`

### A. Provider Parity & Normalization
* Extended `PROVIDERS` set:
  ```javascript
  const PROVIDERS = new Set(['claude', 'claude-code', 'codex-cli', 'codex', 'antigravity', 'gemini']);
  ```
* Seamless provider normalization in task creation:
  * `'codex'` -> `'codex-cli'`
  * `'claude'` -> `'claude-code'`
  * `'gemini'` -> `'antigravity'`
* Removed provider-specific restriction on `expectedArtifacts`. All three first-class providers (`antigravity`, `codex-cli`, `claude-code`) can now declare and produce expected artifacts.

### B. Monotonic Event Sequencing & SSE Last-Event-ID Support
* Added monotonic sequence counter `w.eventSeq` to every workflow.
* Every event payload now carries:
  * `id`: cryptographic UUID for backward compatibility.
  * `seq`: strictly incrementing integer (1, 2, 3...).
  * `eventId`: `${w.id}:${w.eventSeq}`.
* Added `getEventsSince(workflowId, lastEventId)`:
  Enables standard Server-Sent Events (SSE) `Last-Event-ID` reconnection and stream replay without duplicate delivery.

### C. Atomic Persistence & Automatic Backup Recovery
* Preserved atomic file replacement via temporary file (`tmp`) and `fs.renameSync()`.
* Added automated `.bak` backup copy generation before replacing the store file.
* In `load()`, if the primary `workflows.json` is missing or corrupted, the scheduler automatically recovers state from `workflows.json.bak`.

### D. Workflow Status Correction
* Fixed latent bug in workflow completion evaluation: when all tasks terminate and one or more were cancelled (with zero failures), the overall workflow status correctly resolves to `'cancelled'` rather than `'failed'`.
