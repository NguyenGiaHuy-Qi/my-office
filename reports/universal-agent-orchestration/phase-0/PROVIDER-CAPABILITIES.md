# PROVIDER CAPABILITIES SPECIFICATION (PHASE 0)

## 1. Normalized Capabilities Matrix

| Capability | Claude Code CLI | OpenAI Codex CLI | Google Antigravity CLI |
| :--- | :--- | :--- | :--- |
| **CLI Binary** | `claude.cmd` | `codex.cmd` | `agy.exe` |
| **Installed Version** | `2.1.322` | `0.167.2` | `1.5.9` |
| **Headless Command** | `claude -p "<prompt>"` | `codex exec "<prompt>"` | `agy -p "<prompt>"` |
| **Output Formats** | `json`, `stream-json`, `text` | `json` (JSONL), `text`, `-o <file>` | `json`, `stream-json`, `text` |
| **Streaming Support** | Yes (`stream-json`) | Yes (`--json` JSONL stream) | Yes (`stream-json` / ACP) |
| **Worktree Support** | Native: `--worktree [name]` | Native: `--worktree` | Managed via My Office Worktree Manager |
| **Sandbox Isolation** | Tool whitelisting / permissions | `--sandbox <read-only\|workspace-write>` | Process boundary & workspace isolation |
| **Max Safe Concurrency** | 2 concurrent sessions | 2 concurrent sessions | 2 concurrent sessions |
| **Equal Roles** | Code, Review, Plan, Test, Audit | Code, Review, Plan, Test, Audit | Code, Review, Plan, Test, Audit |

## 2. Headless Stream Event Shapes

### Claude Code (`stream-json`)
- Events emitted: `message`, `delta`, `tool_use`, `tool_result`, `turn_completed`.
- Final output: Standardized summary and modified files list.

### OpenAI Codex CLI (`--json`)
- Events emitted: `thread.started`, `turn.started`, `item.completed` (`agent_message`), `turn.completed`.
- Telemetry: Returns exact token usage (`input_tokens`, `cached_input_tokens`, `output_tokens`, `reasoning_output_tokens`).

### Google Antigravity CLI (`--output-format json` / `stream-json`)
- Events emitted: `conversation_id`, `status: SUCCESS`, `response`, `duration_seconds`, `num_turns`.
- Telemetry: Returns full usage tokens (`input_tokens`, `output_tokens`, `thinking_tokens`, `total_tokens`).

## 3. Dynamic Agent Selection Matrix
Agent selection is performed dynamically by `server/orchestration/router/agent-router.mjs`:
- Base score: 50 points (neutral equal baseline).
- Language affinities: +15 points for ecosystem alignment.
- Worktree preference: +15 points if native worktree is required and supported.
- QA Performance History: Dynamic score adjustment based on previous pass rates.
- Quota Management: -40 points penalty if quota or rate limit is near exhaustion.

