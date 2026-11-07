# Tool Evaluation Decisions

## Installed and active

| Tool | Capability and compatibility | Cost and limits | Decision |
| --- | --- | --- | --- |
| Graphify 0.9.101 | Local tree sitter code graph for the TypeScript monorepo, including the SQL parser extra. Local code only mode, incremental updates, Codex project skill, and targeted query CLI. | Apache 2.0 code license. Index is local and Git ignored. No model calls during extraction. | Installed with `uv tool install --force --with 'graphifyy[sql]' graphifyy`. Use `pnpm run graph:update` to refresh. The project skill limits graph use to unclear relationships. |
| Obscura | Already installed. Headless exploration and CDP or MCP access. | Apache 2.0. Actual local performance was not measured here. | Keep for exploration under global policy. Never use stealth or evasion. |
| Native Codex delegation | Current CLI supports multi agent collaboration, project scoped profiles, and a configurable concurrency cap. | Uses the user’s normal Codex allowance. More agents add model work and coordination. | Enabled for this repository with a cap of two concurrent subagent threads. Profiles cover code exploration, independent review, docs research, UI critique, and synthetic customer tasks. |
| OpenAI developer docs MCP | Official read only documentation search and retrieval. | No secret or paid API key. May add connection startup work and tools to the session. | Enabled for this repository only. Uses cached catalog startup. |

## Rejected or deferred

| Candidate | Decision | Reason |
| --- | --- | --- |
| GitNexus | Rejected for commercial development without a separate license. | Upstream license is PolyForm Noncommercial 1.0.0. Its normal `analyze` command also writes agent instruction files; `--index-only` avoids that integration side effect. |
| Serena | Deferred. | Current upstream v2.1.0 metadata declares GPL 3.0 or later, while older releases used MIT. The official Codex setup is a global MCP entry. Defer pending license review and a measured language server navigation gap. See https://github.com/oraios/serena and https://github.com/oraios/serena/releases. |
| Graphiti | Rejected for current need. | Adds a persistent service when Markdown and source control are enough. |
| Impeccable and no slop UI | Deferred. | Existing design and accessibility skills are available. Avoid adding overlapping prompt packs before measuring review quality. |
| Anthropic frontend design skill | Deferred. | Not needed to establish a project specific review workflow. |
| agent browser | Deferred. | Apache 2.0, but installing its default browser fetches Chrome. Its Obscura engine support is documented as experimental. Existing policy already routes browsing through Obscura directly. |
| Playwright Test | Defer until a deterministic web regression suite is needed and it can run through Obscura CDP or an explicitly allowed browser exception. | Separate from Playwright MCP. Do not launch Playwright's bundled browser under the global browser policy. Browser installation and CI runtime need justification per repository. |
| Playwright MCP | Not selected. | Overlaps with the existing Obscura path and is not a test runner. |
| UX Gauntlet | Deferred. | MIT project, but its current setup requires Playwright Chromium and a model API key. No paid API was configured. |
| Humanish | Deferred. | MIT project, but hosted desktop cost, privacy, and isolation were not established in this pass. |

## Graphify evidence and limits

The local code only build indexed 453 code files into 3,375 nodes and 8,022 edges. It skipped 89 noncode files, including documentation, and flagged `.npmrc` as sensitive. SQL parsing is enabled. `pnpm run graph:update` completed with zero source changes on a second run.

Graphify’s built in benchmark estimated about 1,554 tokens per query against about 225,000 tokens for its naive full corpus comparison. This is a tool estimate, not observed model usage or a before and after quota measurement. A targeted call impact query missed a known caller that `rg` found immediately, so graph results must be checked against source and tests. The graph is a navigation aid, not an authoritative call graph for this codebase.

## Retrieval policy

- Tiny tasks use `rg` and narrow file reads.
- Medium tasks use TypeScript language navigation when available; query Graphify only when relationships remain unclear.
- Complex cross package changes use one graph query, then verify relevant relationships in source.
- Do not index noncode documents or invoke semantic extraction without a specific, reviewed reason.
