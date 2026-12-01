# UNIVERSAL BINARY DISCOVERY REPORT (PHASE 0)

## 1. Overview
The Universal Binary Discovery Resolver (`server/orchestration/discovery/binary-resolver.mjs`) scans host-specific paths across Windows environments to locate, verify, and assess execution readiness for the three primary AI coding agents: Claude Code CLI, OpenAI Codex CLI, and Google Antigravity CLI.

## 2. Discovery Methodology
- **Search Scope:**
  1. System & User `PATH` environment variable.
  2. Windows Global NPM Directory (`%APPDATA%\npm`).
  3. Google Gemini / Antigravity Directory (`%USERPROFILE%\.gemini\bin`).
  4. Local AppData Programs (`%LOCALAPPDATA%\Programs`).
  5. WindowsApps directories (`%LOCALAPPDATA%\Microsoft\WindowsApps` and `C:\Program Files\WindowsApps`).
- **Binary Format Handling:**
  - Full support for `.cmd`, `.exe`, `.bat` with proper Windows subshell invocation (`cmd.exe /c` for `.cmd` wrappers, direct execution for `.exe`).
- **Verification Criteria:**
  - Binary existence check.
  - Active `--version` probe with 4000ms timeout protection.
  - Authentication status inspection against local credential stores.
  - Headless execution capabilities probe.

## 3. Host Discovery Results

| Provider ID | Target Binary | Discovered Host Path | Verified Version | Auth Method | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `claude-code` | `claude.cmd` | `C:\Users\LENOVO\AppData\Roaming\npm\claude.cmd` | `2.1.322 (Claude Code)` | `session_config` (`~/.claude.json`) | **READY** |
| `codex-cli` | `codex.cmd` | `C:\Users\LENOVO\AppData\Roaming\npm\codex.cmd` | `codex-cli 0.167.2` | `oauth_credentials` (`~/.codex/auth.json`) | **READY** |
| `antigravity` | `agy.exe` | `C:\Users\LENOVO\.gemini\bin\agy.exe` | `1.5.9` | `gemini_host_session` (`~/.gemini/antigravity`) | **READY** |

## 4. Key Discovery Findings
1. **Antigravity CLI Presence:** `agy.exe` is located in `~/.gemini/bin/agy.exe`. Previously undetected because `~/.gemini/bin` was missing from system `PATH`. Resolver now discovers it directly.
2. **Three-Way Parity:** All three agents are installed, version-verified, and hold active local authentication records on the Windows host.

