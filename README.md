# Vanilla Web starter

A zero-dependency JavaScript starter that composes real DOM nodes declaratively and updates them
imperatively in place. Nested factories describe the initial tree. After mount, explicit bindings
and control handles update the nodes they own, without a virtual DOM or an application-wide render
pass.

## Start with a counter

Run `node tool/serve.mjs` and open [the counter](http://127.0.0.1:4173/example/counter/).
`el()` creates the elements below once. The click changes the signal, and the binding
updates only the output's text. Unmounting removes the listener and subscription.

```js
function createCounter(scope) {
  const count = createSignal(0);
  const value = el('output', { attrs: { 'aria-label': 'Count' } });
  const button = el('button', { type: 'button' }, 'Add one');

  scope.listen(button, 'click', () => count.set((n) => n + 1));
  scope.bind(count, (n) => n, (n) => {
    value.textContent = String(n);
  });

  return el('main', {}, el('h1', {}, 'Counter'), value, ' ', button);
}
```

The [counter source](example/src/controls/Counter.mjs) uses only the DOM package. The
[task app](http://127.0.0.1:4173/example/) is the larger example: account switching, async state,
retry behavior, and teardown.

## Repository map

| Location        | Owns                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `packages/core` | Framework-free session lifecycle, revocable session handles, typed failures, safe diagnostics                   |
| `packages/dom`  | Imperative DOM builders (`el`, `svg`, `createSlot`, `fragment`), `setChildren`, `keyedList`, `Scope`, `signals` |
| `packages/ui`   | Theme tokens, layout, accessible controls, loading/error surfaces, and in-place `.update()` handles             |
| `example`       | Runnable counter and task app; the task app includes a synthetic backend |
| `tool`          | Static dev server, syntax checks, zero-dep boundary checks, Node & real-Chrome test suites, CDP browser smoke   |

## DOM & lifecycle model

`packages/dom` builds and updates real browser DOM nodes directly, paired with explicit cleanup
scopes:

- `el(tag, props, ...children)` / `svg(tag, props, ...children)` / `createSlot()` / `fragment()` / `nextId()` — build real HTML/SVG elements with attributes, CSS custom properties, datasets, and listeners.
- `setChildren(parent, ...children)` / `setAttr()` / `setStyle()` / `setInputValue()` — update attributes, styles, values, or children on existing nodes. Retaining a child in place avoids detaching it; reordering children can move a focused node and drop focus.
- `keyedList(container, keyOf, createRow)` — updates retained rows and disposes removed rows. When reordering, it uses the browser's state-preserving move when available and attempts to restore focus and text selection otherwise.
- `createScope()` — hierarchical teardown (`onCleanup`, `listen`, `subscribe`, `child`, `dispose`) to release registered listeners, timers, and store subscriptions at teardown.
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
node tool/serve.mjs          # serve the counter and task app over HTTP
bash tool/check.sh           # full gate: syntax, boundaries, declarations, Node tests, Chromium tests and smokes
bash tool/check.sh --quick   # syntax, boundaries, declarations, and Node tests (no browser launch)
```

Node 22 runs the verification tools. Browsers load `.mjs` files directly over HTTP, with no
dependency installation, build step, or TypeScript compiler required. [Optional declarations](types/README.md)
are for consumers; the verification gate checks their export names without a TypeScript compiler.
Browser CI runs headless Chromium. Firefox and Safari are not covered by that gate.

The earlier strict TypeScript + Vite comparison baseline remains in git history at `08ccd57c`.

## Consume from another app

An app that keeps its own copy of the DOM runtime takes updates with `tool/vendor_dom.mjs` instead
of editing the copy. From the app's root, with this starter checked out next to it:

```sh
node ../vanilla-web-starter/tool/vendor_dom.mjs --write --into src/vendor/dom --script scripts/vendor-dom.mjs
node scripts/vendor-dom.mjs --check --into src/vendor/dom   # in the app's CI; needs no starter checkout
```

`--write` copies the committed `packages/dom/src/*.mjs` and `types/dom/*.d.mts` at the starter's
HEAD, records the commit and each file's SHA-256 in `UPSTREAM.json`, and copies the script itself.
`--check` fails on any edited, missing or extra file, or an edited script copy. Include the repository's [MIT notice](LICENSE) when distributing these copies.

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

## Influences

Greg Marshall's [`marshallworks/ultimate-web`](https://github.com/marshallworks/ultimate-web) (`ignore.js` / `rounded.js`) and [`marshallworks/7GUIs`](https://github.com/marshallworks/7GUIs) demonstrated that returning real `HTMLElement` nodes directly without a build step or virtual DOM covers standard GUI tasks cleanly. `vanilla-web-starter` builds on that zero-dependency, zero-build premise for multi-step stateful apps by adding explicit LIFO cleanup scopes, keyed in-place updates, accessible controls, and session/request isolation.

See [the architecture contract](docs/architecture.md) for ownership and lifecycle rules.

## Related work

- [Lit](https://lit.dev/docs/components/rendering/) updates real DOM from reactive templates, with
  no virtual DOM. [A build step is optional](https://lit.dev/docs/tools/requirements/), and its
  [starter kits](https://lit.dev/docs/tools/starter-kits/) are useful points of comparison. This
  starter uses explicit bindings and mutation handles instead of a template renderer.
- [Blink.new's HTML/CSS/JS starter](https://blink.new/p/simple-html-js-css-web-app-starter-8e7hn54m)
  is a comparable scaffold for plain web technologies, not an influence on this runtime.

## License

[MIT](LICENSE)
