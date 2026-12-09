# Vanilla Web starter

Build a browser app with plain JavaScript, zero dependencies, and no install or build step.
In the counter, clicking the button changes just the number. In the task app, switching accounts
clears the old account’s drafts and stops its updates. Both examples show the same pattern:
decide what changes and when it should stop.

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

## How updates work

The [architecture guide](docs/architecture.md#how-views-update-and-clean-up) shows how to update
one part of a view, keep a row as it moves, and stop updates when a view is removed.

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
[Starter CI](https://github.com/clocksmith/vanilla-web-starter/actions/workflows/check.yml) runs
headless Chromium. Firefox and Safari are not covered by that gate.

The earlier strict TypeScript + Vite comparison baseline remains in git history at `08ccd57c`.

## What we measured

We compared the vanilla starter and the React starter with React Compiler on one task: build a
shared panel editor, then make two requested changes. Each starter got four runs. At each step,
a fresh Claude Sonnet 5.5 assistant picked up the submitted code without seeing the previous
assistant’s conversation. Hidden automated tests decided whether a run could move on: 66 checks
after the build, 84 after the first change, and 94 after the second. Later steps also checked
that earlier behavior still worked.

Both starters completed all four runs. The median final build contained 10.7 KB of gzipped
JavaScript for vanilla and 76.4 KB for React. That’s a size difference on one app. The study did not
show that either app felt faster to use or that either starter was easier for an assistant to work with.

[Full results and method](https://github.com/clocksmith/gamma/blob/7561c203b084b42d262ae06d4f8e25bbed5467dd/projects/ui_default_bench/stage2/RESULT.md)

The [Stage 3 setup](https://github.com/clocksmith/gamma/tree/main/projects/ui_default_bench/stage3) is for a separate comparison on a new task. The scored study has not run.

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
