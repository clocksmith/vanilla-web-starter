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
- `scope.bind(store, select, apply, equals?)` — keeps existing DOM in step with one slice of a store: applies now, again only when the selection changes, and stops with the scope. Each view binds what it shows, so no shared render function has to remember every view. `shallowEqual` is the comparison for selections that build an array or object.
- `createEmitter<T>()` — typed change events for updates that are not a single value; `scope.subscribe(emitter.subscribe, listener)` passes the event through. `keyedList(...).get(key)` returns one live row for a targeted update.
- `mount(container, (scope) => node)` — mounts an imperative root view and returns `{ unmount }`.
- `@vanilla-web-starter/dom/testing` — `render()` and `cleanup()` test helpers for jsdom.

## Controls

`packages/ui` ships the controls apps keep needing, each `createX(props) -> { element, update }`:
`createTextField`, `createComposer`, `createToggleGroup`, `createStatus`, `createSelectableList`,
`createLog` (with `followBottom`), `createGrid`, `createSplitLayout`, plus buttons, notices and
`createAsyncContent`. `isPrimaryModifier(event)` and `isComposingKey(event)` answer the two keyboard
questions every shortcut handler asks. A control only one app needs goes in `example/src/controls/`
with its own stylesheet, not in `packages/ui`.

## Run and verify

```sh
npm install
./tool/check.sh   # prettier, tsc -b, test typecheck, boundaries, vitest, consumer pack check, vite build, browser smoke
npm run check:quick   # the same without packing, the production build and the browser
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

## Prior art

Greg Marshall's [`marshallworks/ultimate-web`](https://github.com/marshallworks/ultimate-web) (`ignore.js` / `rounded.js`) and [`marshallworks/7GUIs`](https://github.com/marshallworks/7GUIs) demonstrated that returning real `HTMLElement` nodes directly without a build step or virtual DOM covers standard GUI tasks cleanly. `vanilla-web-starter` builds on that premise for multi-step stateful apps by adding strict TypeScript, explicit LIFO cleanup scopes, keyed in-place updates, and session/request isolation.

See [the architecture contract](docs/architecture.md) for ownership and lifecycle rules.
