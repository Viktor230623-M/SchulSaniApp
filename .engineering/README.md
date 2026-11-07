# Engineering Operations

This directory holds concise, version controlled setup guidance. Source code and tests override any remembered description here. Update a note when its documented behavior becomes stale. Archive obsolete execution notes rather than copying conversation histories into every session.

## Current operating model

Codex desktop remains the primary interface. Use direct work for small tasks and native Codex delegation for independent work that benefits from parallel execution. Use a bounded number of agents, normally at most two spawned agents plus the coordinator. Keep each handoff to an objective, files or symbols, constraints, acceptance criteria, and evidence requested. Do not delegate just to create activity.

Keep knowledge in Markdown and existing product documentation. Add a decision record only for a durable architecture choice. Do not add a database or graph service until a measured retrieval problem justifies it. Never store secrets, private user data, or production records here.

## Autonomy boundary

Routine reversible repository work should proceed without a confirmation round trip. Approval remains required for production deployment, destructive changes, paid services, secrets, sensitive global configuration, and sensitive production data. These boundaries match the user supplied operating directive.

## Verification flow

1. Read the relevant source, config, tests, and current Git state.
2. State a compact objective and acceptance criteria in the task handoff.
3. Make the smallest coherent change.
4. Run focused checks, then broader checks when the risk warrants them.
5. Ask an independent reviewer to inspect meaningful changes and evidence.
6. Integrate only after the review defects are addressed.
7. Report changed files, checks, evidence, and unresolved risks.

For low risk edits, combine implementation and focused review. Stop repeated review cycles when they no longer produce measurable progress and report the blocker.

## Retrieval and resource use

Start with targeted search and file ranges. Use language server navigation when installed and useful. Use one structural index when dependency relationships are unclear; do not run multiple overlapping retrieval tools. Label estimates and missing usage data honestly. Subscription allowance is shown in the Codex app usage controls, not inferred from aggregate token counters.

## Browser and product review

Use Obscura for lightweight browsing and local browser workflows under the global policy. Use deterministic browser tests and screenshots for interaction or visual claims. Synthetic user feedback is exploratory evidence; only reproducible failures count as verified defects. Use synthetic accounts and data.

## Repository commands

- `pnpm run verify`
- `pnpm run typecheck`
- `pnpm run build`
- `pnpm run graph:update` refreshes the local code only Graphify index without model backed extraction.

Inspect `package.json` before relying on this list.
