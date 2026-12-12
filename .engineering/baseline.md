# Setup Baseline

Captured 2026 11 03 before repository instruction changes.

## Machine and tools

- macOS 27.2, Apple Silicon Mac17,2, 10 CPU cores, 16 GiB memory.
- Codex CLI 0.166.0 alpha.5.1 bundled with ChatGPT desktop.
- Default model `gpt-6-luna`, reasoning effort `medium`.
- Codex approval policy `never`, sandbox mode `danger-full-access`.
- Claude Code 2.1.296, default permission mode `bypassPermissions`.
- Git 2.55.0, Node 24.20.0, pnpm 12.3.4, Obscura installed.
- Codex MCP configuration includes Remotion documentation, Node REPL, Computer Use, and REA. The CLI also reports additional discovered servers; status is not a verification that their tools work in a project session.
- Native Codex multi agent capability is available in the installed feature list. This task did not run a delegation benchmark.
- Codex CLI reports its worktrees feature as removed; the Codex desktop app has documented worktree workflows. Use the app for isolated worktrees and verify the current UI before assuming a CLI workflow exists.

## Repository state

- Primary repository: `~/dev/personal/SchulSaniApp`.
- Branch `codex/security-ui-release-audit`, revision `555c819`.
- The repository worktree was clean before these changes.
- `pnpm run verify`, `pnpm run typecheck`, and `pnpm run build` are declared in the root package manifest.

## Baseline limits

No representative task corpus, before and after token report, latency sample, model cost data, or independent agent comparison was available. No efficiency benchmark is claimed. Codex plan allowance is account specific and should be read in the app Usage and Billing view or supported CLI status command. Tool and session aggregate counts are not a substitute for billed usage.

## Awake state

`caffeinate -dimsu` was started for this work session. It ends when its process is stopped or this execution session is terminated. It does not install a persistent launch agent.

## Post setup state

- `uv` 0.13.7 and Graphify 0.9.101 are installed in isolated tool environments. Graphify includes its SQL parser extra.
- The ignored local code graph contains 3,375 nodes and 8,022 edges across the repository. It excludes noncode documents and flagged `.npmrc` as sensitive. The only extraction path is configured with `GRAPHIFY_BACKEND=none` and `--code-only`.
- `pnpm run graph:update` completed. A repeated run found zero source changes. The index is local to each worktree and ignored by Git.
- `.codex/config.toml` enables native multi agent support, caps open subagent threads at two, enables prevent idle sleep while a turn runs, and configures the public OpenAI docs MCP for this repository. `codex mcp list` shows the server as enabled. An actual documentation tool call has not been verified in a live model session.
- Project agent profiles are available for code exploration, independent critique, documentation research, UI critique, and synthetic customer tasks. They inherit the parent session’s permissions and MCP connections.
- The current Codex profile remains GPT 6 Luna at medium effort. User level approval and sandbox settings were not changed.

## Retrieval measurements

Graphify's built in estimate reported about 1,554 tokens per graph query compared with about 225,000 tokens for its naive full corpus comparison, or 144.8 times fewer by its own heuristic. This does not measure billed or subscription usage and is not a before and after result.

A manual change impact probe for `codeChallengeFromVerifier()` took about 0.17 seconds in Graphify and returned no affected nodes. `rg` found the definition and one call site in about 0.01 seconds. The graph missed that call relationship. This small sample does not establish a general speed result; it does establish that source verification remains required.
