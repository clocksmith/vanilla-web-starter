# Vanilla Web starter

Zero-dependency TypeScript starter with three packages (`core`, `dom`, `ui`) and a task example that
mirrors `flutter-starter` and `react-starter` without React or any third-party state/UI runtime.

Targets Node **22** and TypeScript in strict mode.

| Location        | Owns                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/core` | Framework-free session lifecycle, revocable session handles, typed failures, safe diagnostics                   |
| `packages/dom`  | Canonical zero-dep DOM runtime: JSX runtime, keyed LIS reconciler, `component(setup)`, Light-DOM element host   |
| `packages/ui`   | Theme tokens, layout, accessible controls, loading/error surfaces and interaction states                        |
| `example`       | App bootstrap (`<starter-app>`), composition, task models, repository reconciliation, synthetic backend, routes |
| `tool`          | Formatting, type checks, boundary checks, tests, independent consumer verification                              |

## Component & state model

`packages/dom` provides `component((ctx) => ...)` as its primary stateful authoring primitive:

- `ctx.id()` — stable unique ID per mounted instance for `aria-*` and `for` wiring.
- `ctx.subscribe(sub)` — subscribes to external stores (`coordinator`, repositories, signals) with automatic cleanup.
- `ctx.invalidate()` — schedules a batched microtask re-render when closure state changes.
- `ctx.afterRender(fn)` — runs layout/focus/scroll callbacks synchronously after each DOM commit.
- `ctx.provide(Context, value)` / `ctx.inject(Context)` — scoped context injection without wrapper ceremony.
- `ctx.onCleanup(fn)` — deterministic teardown on unmount or keyed replacement.

Familiar React-shaped adapters (`useState`, `useEffect`, `useSyncExternalStore`, `useContext`, etc.)
share the exact same underlying instance state, effect queues and context cells so components can
interoperate seamlessly or migrate incrementally.

## Run and verify

```sh
npm install
npm run check     # prettier, tsc -b, test typecheck, boundaries, vitest, consumer pack check, vite build
npm run dev       # build packages and serve the example
```

See [the architecture contract](docs/architecture.md) for ownership and lifecycle rules.
