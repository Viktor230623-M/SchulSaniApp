# Product UI Review

Use this for meaningful interface changes. Follow the product’s existing visual language and functional requirements. Do not impose a generic theme.

## Review steps

1. Identify the intended user, task, device sizes, current design tokens, and existing components.
2. Inspect the changed screen with realistic content. Include loading, empty, error, and restricted states when the feature has them.
3. Check desktop and narrow layouts for web. For React Native screens, use the simulator or device flow already used by the project.
4. Check keyboard access, visible focus, labels, contrast, text scaling, and touch target size.
5. Use the `ui_critic` agent for meaningful changes. Ask it to inspect actual screenshots and current code, not a builder description.
6. Keep reproducible interaction failures separate from subjective design feedback.

For web browsing, use Obscura under the global browser policy. Treat it as evidence for the rendered build. Use another browser only when the site is incompatible with Obscura or the task explicitly requires a headed user browser, as allowed by the global policy.
