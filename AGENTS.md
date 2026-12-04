# Vanilla Web starter

When working inside Deco, follow [the workspace operating rules](../AGENTS.md).
This file adds repository-specific guidance; standalone checkouts use it directly.

Build zero-dependency packages `@vanilla-web-starter/core`, `@vanilla-web-starter/dom` and
`@vanilla-web-starter/ui`, plus a runnable example that consumes only their public entries. Keep
ownership and lifecycle boundaries strict and free of external runtime libraries.

## Architecture

- Follow the ownership and lifecycle rules in the [architecture contract](docs/architecture.md).
- `packages/core` is plain TypeScript: session lifecycle, typed failures and safe diagnostics.
- `packages/dom` is the canonical zero-dependency DOM runtime: automatic JSX runtime, keyed list
  patcher (LIS + empty conditional slots), delegated events, caret-preserving inputs, SVG/HTML
  namespaces, `component(setup)` (`onCleanup`, `subscribe`, `invalidate`, `id`, `afterRender`,
  `provide`, `inject`) and `defineLightElement`. Keep runtime dependencies at zero.
- `packages/ui` contains tokens, layout and accessible controls built on `@vanilla-web-starter/dom`.
- The example owns task models, repository reconciliation, context composition, the session gate,
  navigation and Light-DOM custom element bootstrap.
- Downstream copies (such as Reploid's `@reploid/poolday-dom`) record their upstream commit here;
  runtime fixes land in `packages/dom` first and sync downstream cleanly.

## Validation

- `tool/architecture.json` defines checked ownership; `docs/architecture.md` owns the component
  map and lifecycle rules.
- Run `npm run check` (`bash tool/check.sh`) to verify formatting, project references, test types,
  architecture boundaries, all tests, consumer packing and the production Vite build.
- Preserve unrelated files. Use plain language and no emojis. Do not publish or deploy without
  user direction.
