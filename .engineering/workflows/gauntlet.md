# Proportional Engineering Review

## Small changes

Make the change directly. Inspect the diff and run the narrowest relevant check. State the evidence in the handoff.

## Meaningful changes

### Define

Record the objective, existing behavior, acceptance criteria, constraints, and relevant commands.

### Build

The builder reads the relevant code, implements the change, updates appropriate checks, and reports changed paths and observed results.

### Critique

A fresh reviewer inspects the actual diff and check output. Return pass or fail, defects by severity, reproduction steps, missing criteria, regression risks, and concrete fixes. A builder summary is not evidence.

### Correct and integrate

Return actionable failures to the builder. Limit correction rounds. Integrate after the reviewer confirms the concrete issues are resolved. Run cross package checks when dependencies span packages.

## High risk changes

Use specialized security, data, performance, or release review when the change affects those areas. Production actions remain behind the approval boundary in `.engineering/README.md`.

## Handoff template

- Objective:
- Acceptance criteria:
- Constraints:
- Owned files or symbols:
- Verification commands:
- Result and evidence:
- Known risks:
