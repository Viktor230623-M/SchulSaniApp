# SchulSaniApp Engineering Guide

## Identity

SchulSaniApp is an Expo and React Native client with an Express and Drizzle API and end to end encrypted data flows. Keep Codex as the primary engineering interface.

## Working rules

- Act directly on routine, reversible local work. Do not ask for approval before reading, editing, or verifying project files.
- When a requested build, test, or release step fails, investigate the cause, fix it, rerun the step, and verify the outcome before handing off. Report a blocker only when it cannot be resolved safely with the available access.
- Preserve user changes and the current branch. Use a separate Git worktree for parallel changes when the Codex app supports it.
- Keep tasks small. Delegate only independent work with clear ownership and expected evidence. Use one agent for small edits.
- Read current source, configuration, and tests before relying on stored notes.
- Never put secrets, credentials, private user data, or production records into project memory.
- Keep human approval for production deployment, destructive operations, purchases, secret handling, sensitive global configuration, and access to sensitive production data.
- Do not bypass subscription limits, rate limits, or access controls.

## Repository map

- `apps/` and workspace packages contain application code when present.
- `docs/` contains product, security, operations, and engineering documentation.
- `scripts/` contains repository tooling.
- `.engineering/` contains concise engineering workflows and setup decisions.
- `AGENTS.md` is the routing layer. Load deeper guidance only when relevant.

Use `rg --files` to confirm paths before assuming a package layout.

## Commands

- `pnpm run verify` runs the repository verification workflow.
- `pnpm run typecheck` checks TypeScript projects.
- `pnpm run build` runs type checks and package builds.

Run focused checks first, then the broadest relevant repository command. Report commands and actual outcomes.

## Tool routing

- Small changes: `rg`, inspect relevant files, edit directly, run focused verification.
- Unfamiliar dependencies or cross package work: trace imports and references first. Use symbol or graph tools only when present and when ordinary search leaves material uncertainty.
- Browser work: follow the global Obscura policy. Do not enable stealth or evasion.
- OpenAI product questions: check current official OpenAI documentation. Usage and features change over time.
- Do not install a tool or add an MCP server without recording its purpose, license, maintenance, and ongoing cost.

## Acceptance

A change is ready when its behavior is implemented, relevant checks have run, important risks are reviewed, and the handoff names changed files and evidence. For meaningful changes, use the proportional review loop in `.engineering/workflows/gauntlet.md`.

See `.engineering/README.md` for operating guidance and baseline evidence.

## Code graph

Use `$code-graph` for Graphify routing. Run `pnpm run graph:update` to refresh the local index. Keep the index code only and ignored by Git. Search and TypeScript navigation remain the first choice for small or clear tasks. Graph results are hints; verify them against source and tests.

## Interface review

For meaningful screen changes, use `.engineering/workflows/ui-review.md` and the `ui_critic` profile. Use `.engineering/workflows/customer-simulation.md` and `customer_simulator` only for requirement based tasks on a local build with synthetic data.

## Demo site screenshots
When an app screen shown on the demo site changes materially, recapture all four demo screens in German and English in the iOS simulator and replace the matching files under `landing-site/screens/`. Check that both interface labels and example content use the correct language. Follow `docs/demo/LANDING_SCREENSHOT_REFRESH.md` before deployment.
