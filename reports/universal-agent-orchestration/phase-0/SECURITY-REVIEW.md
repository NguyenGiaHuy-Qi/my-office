# SECURITY REVIEW: UNIVERSAL AGENT ORCHESTRATION (PHASE 0)

## 1. Permission Model & Safeguards
- **No Automatic Elevation:**
  - Adapters strictly refuse to enable `--dangerously-skip-permissions` or `--sandbox danger-full-access` by default.
  - Codex CLI defaults to `--sandbox workspace-write` or `read-only`. Full access requires explicit human approval flag (`approvalVerified === true`).
- **Permission Registry Alignment:**
  - Tasks dispatched through the orchestration layer must pass through `server/tools/permission-registry.mjs` and `security-policy-engine.mjs`.

## 2. Secret Redaction & Token Protection
- Both `base-agent-adapter.mjs` and `handoff-engine.mjs` implement regex-based secret redaction:
  - Anthropic API keys (`sk-ant-...`)
  - OpenAI API keys (`sk-...`)
  - Google Gemini API keys (`AIza...`)
  - GitHub personal access tokens (`ghp_...`)
  - Bearer authentication headers
- Redacted strings are replaced with `[REDACTED_SECRET]` before saving to disk or forwarding downstream.

## 3. Prompt Injection Defense in Handoffs
- Downstream prompts assembled via `assembleDownstreamContext()` separate upstream user instructions from upstream machine outputs using strict Markdown boundary sections:
  `=== CONTEXT FROM UPSTREAM DEPENDENCIES ===`.
- Upstream outputs are sanitized and capped (max 4,000 characters for summaries, max 8,000 characters for excerpts) to prevent context hijacking or prompt bloat.

## 4. Boundary Protection for Independent Projects
- The Universal Worktree Manager and Execution Runner enforce path boundaries via `isSafePath()`.
- Access to independent repositories `D:\somehting code\xuongphim` and `D:\videoaitool` is strictly isolated; worktrees are constrained to `.orchestration-worktrees/` inside the My Office root directory.

