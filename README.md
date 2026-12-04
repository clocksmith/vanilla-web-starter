# Vanilla Web starter

Zero-dependency TypeScript starter with three packages (`core`, `dom`, `ui`) and a task example that
mirrors `flutter-starter` and `react-starter` with pure imperative DOM — no React, no JSX, no
virtual DOM, and no hooks.

Targets Node **22** and TypeScript in strict mode.

| Location        | Owns                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `packages/core` | Framework-free session lifecycle, revocable session handles, typed failures, safe diagnostics          |
| `packages/dom`  | Canonical zero-dep imperative DOM helpers: `el`, `svg`, `setChildren`, `keyedList`, `Scope`, `signals` |
| `packages/ui`   | Theme tokens, layout, accessible controls, loading/error surfaces, and in-place `.update()` handles    |
| `example`       | App bootstrap (`main.ts`), composition, task models, repository reconciliation, synthetic backend      |
| `tool`          | Formatting, type checks, boundary checks, tests, independent consumer verification                     |

## DOM & lifecycle model

`packages/dom` builds and updates real browser DOM nodes directly, paired with explicit cleanup
scopes:

- `el(tag, props, ...children)` / `svg(tag, props, ...children)` — create real HTML/SVG elements with typed attributes, CSS custom properties, datasets, and listeners.
- `setChildren(parent, ...children)` — reconciles child nodes in place, keeping unchanged elements attached so focus and form state are preserved.
- `keyedList(container, keyOf, createRow)` — updates keyed rows in place and disposes removed rows cleanly.
- `createScope()` — hierarchical teardown (`onCleanup`, `listen`, `subscribe`, `child`, `dispose`) so listeners, timers, and store subscriptions never leak.
- `createSignal(initial)` / `batch(fn)` — minimal synchronous observable values with batched notification.
- `mount(container, (scope) => node)` — mounts an imperative root view and returns `{ unmount }`.

## Run and verify

```sh
npm install
npm run check     # prettier, tsc -b, test typecheck, boundaries, vitest, consumer pack check, vite build
npm run dev       # build packages and serve the example
```

See [the architecture contract](docs/architecture.md) for ownership and lifecycle rules.
