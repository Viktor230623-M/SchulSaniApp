---
name: code-graph
description: Use the local Graphify code graph for cross package dependency questions, call paths, and change impact when targeted search and TypeScript navigation leave relationships unclear. Keep indexing code only and do not run model backed semantic extraction.
---

# Local code graph

## When to use

- Tiny tasks use `rg` and direct file reads without a graph query.
- Medium tasks use TypeScript language services or references first. Query Graphify only if relationships remain unclear.
- Complex cross package work may use Graphify for dependency or call path discovery, then inspect current source before changing it.

## Safety and freshness

- The index is local and ignored by Git. Each Git worktree has its own index.
- Only index code. Run `GRAPHIFY_BACKEND=none graphify . --code-only --no-cluster --no-viz` from the repository root.
- Refresh incrementally with `pnpm run graph:update` after source changes.
- Never index environment files, credentials, private user data, or production records. The current `.gitignore` is applied by Graphify.
- Do not run Graphify install commands. They can modify project instruction files. This skill is the reviewed project routing layer.
- Treat graph results as navigation hints. Confirm conclusions against current code and tests.

## Queries

Use a narrow question and a bounded result:

```sh
graphify query "What calls <symbol> and which packages depend on it?" --budget 1200
graphify affected "<symbol>" --depth 2
graphify path "<source symbol>" "<target symbol>"
```

Check that `graphify-out/graph.json` exists and is current before relying on it. If it is absent or stale, update it first.
