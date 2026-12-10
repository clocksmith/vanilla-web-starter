# Vanilla Web starter

Build a browser app with plain JavaScript, zero dependencies, and no install or build step.
In the counter, clicking the button changes just the number. In the task app, switching accounts
clears the old account’s drafts and stops its updates. Both examples show the same pattern:
decide what changes and when it should stop.

It is also a bet: plain DOM is a better target than React for code that a coding agent writes.
[The reasons](#why-plain-dom-when-a-coding-agent-writes-the-code) and
[the evidence so far](#how-it-compares-with-react) are below.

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

## Why plain DOM when a coding agent writes the code

Frameworks earned their place by saving people typing and by giving a team one way to do things.
An agent types cheaply and rereads the code every time it works. What it needs is code where
nothing happens out of sight. We think that favors the platform over a framework, for the
reasons below. Each one says how far it is backed.

- **The code that runs is the code that was written.** No compiler, bundler or transpiler sits
  between an edit and the page. An error points at the line the agent wrote, and the loop is save
  and reload. _True of this repo. Its effect on agents is not measured._
- **Updates and cleanup are written down.** `scope.bind` names the node that changes, and a
  `Scope` ends its listeners and subscriptions when the view is removed. In React, when a
  component renders again, when an effect runs and what a closure captured follow rules that are
  not in the file being edited. Our bet is that an agent makes fewer mistakes when those rules are
  on the page. _Not shown: both starters passed every hidden check in the comparison below._
- **The whole runtime fits in one read.** `packages/dom` is 863 lines, and the three packages
  together are about 2,500. An agent can read the implementation in place of recalling an API
  from training. _True of this repo._
- **Nothing to install and nothing to drift.** No dependency can change under the app, and none
  can differ from the version a model learned. _True of this repo._
- **Checks run in a real browser.** The DOM, control and example tests drive headless Chromium,
  the engine a visitor has, not a simulated DOM. _True of this repo._
- **Less code ships.** _Measured on one app: 65.7 KB less gzipped JavaScript._

The case against is real. Every model has seen far more React than it has seen `el()` and
`scope.bind`, so an agent has to learn this starter from the repository. React also brings
component libraries, server rendering and a hiring pool that this starter does not.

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

## How it compares with React

We ran one controlled comparison with the
[React starter](https://github.com/clocksmith/react-starter), which uses React Compiler. The task:
build a shared panel editor, then make two requested changes. Each starter got four runs. At each
step, a fresh Claude Sonnet 5.5 agent picked up the submitted code without seeing the previous
agent’s conversation. Hidden automated tests decided whether a run could move on: 66 checks after
the build, 84 after the first change, and 94 after the second. Later steps also checked that
earlier behavior still worked. How large a difference had to be to count was fixed before the run.

Four runs per starter. Values are medians at the final step unless the row says otherwise.

| Measure                                        | Vanilla |   React | Counts as a difference?                  |
| ---------------------------------------------- | ------: | ------: | ---------------------------------------- |
| Runs that passed all three steps               |  4 of 4 |  4 of 4 | No                                       |
| Gzipped JavaScript shipped                     | 10.7 KB | 76.4 KB | Yes                                      |
| Time until ready on a cold load                |  143 ms |  199 ms | No. 56 ms sooner; the minimum was 100 ms |
| Typing delay on a slowed CPU (75th percentile) | 29.8 ms | 29.5 ms | No                                       |
| Output tokens the agent used                   |  12,899 |  15,671 | No. 18% fewer; the minimum was 25%       |
| Lines the agent added                          |     165 |     243 | No minimum was set                       |
| Average cost per finished app, all three steps |   $1.52 |   $1.68 | No. Vanilla was cheaper in 3 of 4 pairs  |

What that shows:

- **Size is the solid result.** The gap held at 65.7 KB while each app grew by 1.2 KB across the
  two changes. That points to a fixed cost of React’s runtime, not of the app code, so it matters
  less as an app grows.
- **Vanilla was ready sooner at every step, by too little to count.** It led by 52 to 68 ms
  (27 to 34%), and the two starters’ ranges never overlapped. The minimum set beforehand was
  100 ms, so we do not claim it. Typing delay was the same.
- **The agent wrote less for vanilla at every step, never by enough to count.** Vanilla runs used
  9 to 18% fewer output tokens and added 20 to 32% fewer lines, and cost 10% less overall. Four
  runs cannot establish differences that small.

Hold these against the result:

- The benchmark bundled and minified the vanilla app with esbuild before measuring it. This
  starter has no build step. Served as it is, the task example is 32 module requests and 112 KB of
  JavaScript (37 KB if the host gzips each file). The included dev server does not compress.
- Vanilla was timed first in every pair, so an effect of order cannot be ruled out.
- One model, one app, desktop Chromium, and four runs per starter.
- An [earlier round](https://github.com/clocksmith/gamma/blob/218562e48e7626ccd5cd86385a2b9bb93e80913c/projects/ui_default_bench/stage1/RESULT.md)
  on a different task went worse for us. That week’s plain JavaScript starter passed the first
  step in 0 of 3 runs and React in 3 of 3. No React run finished all three steps, and the
  TypeScript and Vite version this starter replaced finished 1 of 3. Three runs cannot separate
  the starters.

Choose React when you need its component libraries, server rendering or a framework built on it,
or when your team already works in React or shares code with React Native.

[Full results and method](https://github.com/clocksmith/gamma/blob/3d2f628a8a3f5b03d7c373d5c538bdc12e09bbf5/projects/ui_default_bench/stage2/RESULT.md)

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
