# Vanilla Web starter

Zero-dependency TypeScript starter with three packages (`core`, `dom`, `ui`) and a task example
built with pure imperative DOM — no framework runtime, no JSX, no virtual DOM, and no hooks.

Targets Node **22** and TypeScript in strict mode.

| Location        | Owns                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/core` | Framework-free session lifecycle, revocable session handles, typed failures, safe diagnostics                   |
| `packages/dom`  | Imperative DOM builders (`el`, `svg`, `createSlot`, `fragment`), `setChildren`, `keyedList`, `Scope`, `signals` |
| `packages/ui`   | Theme tokens, layout, accessible controls, loading/error surfaces, and in-place `.update()` handles             |
| `example`       | App bootstrap (`main.ts`), composition, task models, repository reconciliation, synthetic backend               |
| `tool`          | Formatting, type checks, boundary checks, tests, independent consumer verification                              |

## DOM & lifecycle model

`packages/dom` builds and updates real browser DOM nodes directly, paired with explicit cleanup
scopes:

- `el(tag, props, ...children)` / `svg(tag, props, ...children)` / `createSlot()` / `fragment()` / `nextId()` — build real HTML/SVG elements with typed attributes, CSS custom properties, datasets, and listeners.
- `setChildren(parent, ...children)` / `setAttr()` / `setStyle()` / `setInputValue()` — update existing DOM nodes and child lists in place so focus, caret position, and form state are preserved.
- `keyedList(container, keyOf, createRow)` — updates keyed rows in place and disposes removed rows cleanly.
- `createScope()` — hierarchical teardown (`onCleanup`, `listen`, `subscribe`, `child`, `dispose`) so listeners, timers, and store subscriptions never leak.
- `createSignal(initial)` / `batch(fn)` — minimal synchronous observable values with batched notification.
- `mount(container, (scope) => node)` — mounts an imperative root view and returns `{ unmount }`.
- `@vanilla-web-starter/dom/testing` — `render()` and `cleanup()` test helpers for jsdom.

## Run and verify

```sh
npm install
./tool/check.sh   # prettier, tsc -b, test typecheck, boundaries, vitest, consumer pack check, vite build
npm run dev       # build packages and serve the example
```

Vitest aliases workspace package entries directly to `src/`, so `npm test` tests live TypeScript
changes immediately. Run `npm run build` (or `./tool/check.sh`) before packing or consuming built
outputs. Unit and DOM tests run in Node and jsdom and do not replace real-browser verification.

## Consume from another app

The packages are private and workspace-local (unpublished). Build them here first
(`npm install && npm run build`), then depend on them by path:

```json
{
  "dependencies": {
    "@vanilla-web-starter/core": "file:../vanilla-web-starter/packages/core",
    "@vanilla-web-starter/dom": "file:../vanilla-web-starter/packages/dom",
    "@vanilla-web-starter/ui": "file:../vanilla-web-starter/packages/ui"
  }
}
```

```ts
import { SessionCoordinator } from '@vanilla-web-starter/core';
import { mount } from '@vanilla-web-starter/dom';
import { ActionButton, createNoticeHost, PageSurface, UiTheme } from '@vanilla-web-starter/ui';
import '@vanilla-web-starter/ui/styles.css';

const coordinator = new SessionCoordinator();
mount(document.getElementById('root')!, (scope) => {
  const { element } = createNoticeHost(scope, {
    children: PageSurface({
      title: 'App',
      children: ActionButton({
        label: 'Sign in',
        pendingLabel: 'Switching',
        onPress: () => void coordinator.activate({ accountId: 'A' }),
      }),
    }),
  });
  return UiTheme({ seedColor: '#315b54', children: element });
});
```

See [the architecture contract](docs/architecture.md) for ownership and lifecycle rules.
