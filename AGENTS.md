# Vanilla Web starter

When working inside Deco, follow [the workspace operating rules](../AGENTS.md).
This file adds repository-specific guidance; standalone checkouts use it directly.

Build zero-dependency packages `@vanilla-web-starter/core`, `@vanilla-web-starter/dom`, and
`@vanilla-web-starter/ui`, plus a runnable example that consumes only their public entries. Keep
ownership and lifecycle boundaries strict and free of external runtime libraries, JSX, virtual DOM,
and hooks.

## Architecture

- Follow the ownership and lifecycle rules in the [architecture contract](docs/architecture.md)
  and the DOM runtime inventory in the [README](README.md).
- `packages/core` is plain TypeScript: session lifecycle, typed failures, and safe diagnostics.
- `packages/dom` is the zero-dependency imperative DOM and cleanup-scope runtime. Keep runtime
  dependencies at zero.
- `packages/ui` contains tokens, layout, and accessible controls with in-place `.update()` handles
  built on `@vanilla-web-starter/dom`.
- The example owns task models, repository reconciliation, scoped composition, `SessionGate`,
  navigation, and root `mount()` in `example/src/main.ts`.

## Validation

- `tool/architecture.json` defines checked ownership; `docs/architecture.md` owns the component
  map and lifecycle rules.
- Run the touched package's tests (`npx vitest run packages/core`, `packages/dom`, `packages/ui`,
  `example` or `tool`); reserve the full `tool/check.sh` for releases and cross-package or `tool/`
  changes.
- Rebuild (`npm run build`) after changing a package before running the example or its tests.
- Add meaningful tests for lifecycle races, stale responses, cleanup and component interaction.
- Preserve unrelated files. Use plain language and no emojis. Do not publish or deploy without
  user direction.
