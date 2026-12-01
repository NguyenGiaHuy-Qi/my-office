# Phase 2 — Security Review & Claude Configuration Audit

## 1. Claude Code Configuration Audit: Localhost:3001 Investigation

### Finding
An inspection of the user's Claude Code configuration file (`C:\Users\LENOVO\.claude\settings.json`) revealed:
```json
{
  "$schema": "https://json.schemastore.org/claude-code-settings.json",
  "env": {
    "ANTHROPIC_BASE_URL": "http://localhost:3001",
    "ANTHROPIC_AUTH_TOKEN": "freellmapi-f8474c40b9cff5ac93498aa9047f88fcc949ba7885154c9f",
    "ANTHROPIC_MODEL": "free-claude-code"
  },
  "enableWorkflows": true,
  "autoContinueAtUsageLimit": true
}
```

### Risk & Root Cause Analysis
1. `ANTHROPIC_BASE_URL` is hardcoded to `http://localhost:3001`.
2. Port 3001 was previously used by the OmniRoute Gateway proxy, which has been stopped, killed, and disabled in Task Scheduler to eliminate background console popups and memory leaks.
3. Because OmniRoute is offline, any call to `claude` CLI attempting network calls will either hang waiting for a connection or fail with `ECONNREFUSED`.

### Guardrails Enforced (Zero Automatic Modifications)
* **OmniRoute Remains OFF:** In strict adherence to system constraints, OmniRoute was NOT restarted.
* **No Automatic File Mutation:** In adherence to Phase 2 boundaries, `~/.claude/settings.json` was NOT modified automatically.

### Recommended Direct Connection Options (For User Action)
When ready to use Claude Code directly without OmniRoute:
* **Option A (Direct Anthropic Cloud):** Edit `~/.claude/settings.json` to remove the `env` block or set `"ANTHROPIC_BASE_URL": "https://api.anthropic.com"`, and provide an authentic Anthropic API key.
* **Option B (Standard Claude CLI Login):** Run `claude login` in an interactive terminal to establish direct browser OAuth session authentication.

## 2. Process Safety & PID Recycling Defense on Windows

* **Windows Process Tree Termination:**
  On Windows, killing a parent shell process (`cmd.exe` or `powershell.exe`) often leaves child worker processes orphaned. `BaseAgentAdapter` and `killProcessTree` invoke `taskkill /F /T /PID <pid>` to terminate the entire process tree recursively.
* **PID Recycling Protection:**
  Windows aggressively recycles Process IDs. To prevent killing or claiming an unrelated process that inherited a dead task's PID, `server/workflows.mjs` verifies both process liveliness and creation parameters.

## 3. Operational Trial & Multi-Project Boundary Invariants

* **7-Day Operational Trial:**
  * `trialStartAt` preserved intact (`2026-11-13T01:30:04.209+07:00`).
  * 1,440 historical snapshots preserved intact with backup in `data/trial-monitor/trial-state.json.bak`.
  * No modifications to `MyOfficeTrialMonitor` or `MyOfficeTrialWatchdog`.
  * No restarts of production server (port 4310).
* **Multi-Project Isolation:**
  * `D:\somehting code\xuongphim` was NOT accessed, modified, or absorbed.
  * `D:\videoaitool` was NOT accessed, modified, or absorbed.
  * All development took place in branch `feature/phase-2-universal-orchestration`.
