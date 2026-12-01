# NATIVE EXECUTION ADAPTERS ARCHITECTURE (PHASE 0)

## 1. Adapter Design & Class Hierarchy
All execution adapters inherit from `BaseAgentAdapter` (`server/orchestration/adapters/base-agent-adapter.mjs`), ensuring consistent lifecycle management across all three AI agents.

```
                  ┌──────────────────────┐
                  │   BaseAgentAdapter   │
                  └──────────┬───────────┘
                             │
     ┌───────────────────────┼────────────────────────┐
     ▼                       ▼                        ▼
┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
│ ClaudeCodeAdapter│   │   CodexAdapter   │   │AntigravityAdapter│
└──────────────────┘   └──────────────────┘   └──────────────────┘
```

## 2. Standardized Adapter Contract
Each adapter strictly implements:
- `execute(task)`: Asynchronous execution returning a normalized `ExecutionResult`.
- `stream(task, callbacks)`: Real-time event streaming with `onEvent`, `onComplete`, and `onError`.
- `cancel(runId)`: Immediate cancellation with Windows process tree termination (`taskkill /F /T /PID`).
- `getStatus(runId)`: Live query of run record, stdout, stderr, and active state.
- `getCapabilities()`: Provider capability metadata and supported roles.
- `healthCheck()`: Live binary availability and version check.

## 3. Normalized Execution Result Schema
```json
{
  "runId": "run_1794653132000_a1b2c3d4",
  "provider": "antigravity",
  "status": "COMPLETED",
  "startedAt": "2026-11-14T10:44:52.000Z",
  "completedAt": "2026-11-14T10:44:55.000Z",
  "exitCode": 0,
  "stdout": "...",
  "stderr": "",
  "structuredOutput": { "status": "SUCCESS", "response": "..." },
  "filesChanged": ["file1.js"],
  "usage": { "input_tokens": 11652, "output_tokens": 72 },
  "error": null
}
```

## 4. Windows Process Safety Measures
1. **No String Interpolation Injection:** Prompts and flags are passed as array elements to `spawn()`, avoiding shell injection vulnerabilities.
2. **Standard Input Closure:** Interactive CLIs (like `codex exec`) check stdin. `child.stdin.end()` is invoked immediately to prevent CLI processes from waiting indefinitely for piped input.
3. **Orphan Process Prevention:** When a process times out or is cancelled, `killProcessTree()` executes `taskkill /F /T /PID <pid>`, terminating the entire child tree on Windows.
4. **Log Redaction:** All stdout, stderr, and summaries pass through `redactSecrets()`, masking tokens, API keys, and sensitive authorization headers.

