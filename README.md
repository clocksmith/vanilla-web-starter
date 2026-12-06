# Vanilla Web starter

Zero-dependency ES-module (`.mjs`) starter with three runtime modules (`core`, `dom`, `ui`) and a
task example built with pure imperative DOM — no `package.json`, no `node_modules`, no build step,
no TypeScript compiler, no framework runtime, no JSX, no virtual DOM, and no hooks.

Targets Node **22** (for verification tools) and native browser ES modules. The earlier strict
TypeScript + Vite baseline stays pinned in git history at commit `08ccd57c`.

Projects that type-check their own code can use the optional declaration files in
[types/](types/README.md). The starter never reads them.

| Location        | Owns                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/core` | Framework-free session lifecycle, revocable session handles, typed failures, safe diagnostics                   |
| `packages/dom`  | Imperative DOM builders (`el`, `svg`, `createSlot`, `fragment`), `setChildren`, `keyedList`, `Scope`, `signals` |
| `packages/ui`   | Theme tokens, layout, accessible controls, loading/error surfaces, and in-place `.update()` handles             |
| `example`       | HTML entry (`example/index.html`), bootstrap (`main.mjs`), composition, task models, repository, synthetic backend |
| `tool`          | Static dev server, syntax checks, zero-dep boundary checks, Node & real-Chrome test suites, CDP browser smoke   |

## DOM & lifecycle model

`packages/dom` builds and updates real browser DOM nodes directly, paired with explicit cleanup
scopes:

- `el(tag, props, ...children)` / `svg(tag, props, ...children)` / `createSlot()` / `fragment()` / `nextId()` — build real HTML/SVG elements with attributes, CSS custom properties, datasets, and listeners.
- `setChildren(parent, ...children)` / `setAttr()` / `setStyle()` / `setInputValue()` — update existing DOM nodes and child lists in place so focus, caret position, and form state are preserved.
- `keyedList(container, keyOf, createRow)` — updates keyed rows in place and disposes removed rows cleanly.
- `createScope()` — hierarchical teardown (`onCleanup`, `listen`, `subscribe`, `child`, `dispose`) so listeners, timers, and store subscriptions never leak.
- `createSignal(initial)` / `batch(fn)` — minimal synchronous observable values with batched notification.
- `scope.bind(store, select, apply, equals?)` — keeps existing DOM in step with one slice of a store: applies now, again only when the selection changes, and stops with the scope. Each view binds what it shows, so no shared render function has to remember every view. `shallowEqual` is the comparison for selections that build an array or object.
- `createEmitter()` — change events for updates that are not a single value; `scope.subscribe(emitter.subscribe, listener)` passes the event through. `keyedList(...).get(key)` returns one live row for a targeted update.
- `mount(container, (scope) => node)` — mounts an imperative root view and returns `{ unmount }`.
- `packages/dom/src/testing.mjs` — `render()` and `cleanup()` test helpers for browser tests.

## Controls

`packages/ui` ships the controls apps keep needing, each `createX(props) -> { element, update }`:
`createTextField`, `createComposer`, `createToggleGroup`, `createStatus`, `createSelectableList`,
`createLog` (with `followBottom`), `createGrid`, `createSplitLayout`, plus buttons, notices and
`createAsyncContent`. `isPrimaryModifier(event)` and `isComposingKey(event)` answer the two keyboard
questions every shortcut handler asks. A control only one app needs goes in `example/src/controls/`
with its own stylesheet, not in `packages/ui`.

## Run and verify

```sh
node tool/serve.mjs          # serve native ES modules cleanly (open http://127.0.0.1:4173/example/)
bash tool/check.sh           # full gate: syntax, boundaries, Node unit tests, real-Chrome tests, smoke self-test, app smoke
bash tool/check.sh --quick   # syntax, boundaries, and Node unit tests (no browser launch)
```

There is no `npm install` or build step. Browsers load `.mjs` files directly over HTTP, unit
suites run on Node 22's built-in `node --test`, and DOM/UI/app tests run directly inside headless
Chromium via Node's native WebSocket CDP driver (`tool/test_browser.mjs` and `tool/smoke_browser.mjs`).

## Consume from another app

An app that keeps its own copy of the DOM runtime takes updates with `tool/vendor_dom.mjs` instead
of editing the copy. From the app's root, with this starter checked out next to it:

```sh
node ../vanilla-web-starter/tool/vendor_dom.mjs --write --into src/vendor/dom --script scripts/vendor-dom.mjs
node scripts/vendor-dom.mjs --check --into src/vendor/dom   # in the app's CI; needs no starter checkout
```

`--write` copies the committed `packages/dom/src/*.mjs` and `types/dom/*.d.mts` at the starter's
HEAD, records the commit and each file's SHA-256 in `UPSTREAM.json`, and copies the script itself.
`--check` fails on any edited, missing or extra file, or an edited script copy.

Link `packages/ui/styles.css` in HTML and import the public `.mjs` entrypoints directly:

```html
<link rel="stylesheet" href="./packages/ui/styles.css" />
<div id="root"></div>
```

```js
import { SessionCoordinator } from './packages/core/src/index.mjs';
import { mount } from './packages/dom/src/index.mjs';
import { ActionButton, createNoticeHost, PageSurface, UiTheme } from './packages/ui/src/index.mjs';

const coordinator = new SessionCoordinator();
mount(document.getElementById('root'), (scope) => {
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

Greg Marshall's [`marshallworks/ultimate-web`](https://github.com/marshallworks/ultimate-web) (`ignore.js` / `rounded.js`) and [`marshallworks/7GUIs`](https://github.com/marshallworks/7GUIs) demonstrated that returning real `HTMLElement` nodes directly without a build step or virtual DOM covers standard GUI tasks cleanly. `vanilla-web-starter` builds on that zero-dependency, zero-build premise for multi-step stateful apps by adding explicit LIFO cleanup scopes, keyed in-place updates, accessible controls, and session/request isolation.

See [the architecture contract](docs/architecture.md) for ownership and lifecycle rules.
