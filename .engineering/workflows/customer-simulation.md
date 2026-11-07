# Synthetic Customer Task Review

Synthetic task runs supplement user research. They do not establish that real users behave the same way.

## Start conditions

- Use current product requirements, existing support evidence, or documented user research to define a real task and persona.
- Run against a local or isolated test build with synthetic accounts and data.
- Do not use production records or expose private user data.
- Use an existing test account with only the permissions needed for the scenario.

## Persona coverage

Select only personas relevant to the task: first time user, experienced user, confused user, impatient user, user with accessibility needs, mobile user, user facing an error, or user with restricted permissions.

## Run and record

1. Give the simulator one task and only the information that persona would know.
2. Let the simulator attempt the task using the real UI. For web, use Obscura. For the native app, use the project’s simulator or device workflow.
3. Capture the starting state, action sequence, completion result, confusion, and relevant screenshot or reproducible technical evidence.
4. Label each item as observed product behavior, synthetic opinion, or verified defect.
5. Reproduce suspected defects with a deterministic check before adding them to the bug list.

Use the `customer_simulator` agent for bounded task runs. Use the same task wording across iterations when comparing changes. Do not infer product direction from one synthetic run.
