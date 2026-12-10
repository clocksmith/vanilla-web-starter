# Vanilla Web starter

Build a browser app with plain JavaScript: zero dependencies, no install, no build step.

The bet: plain DOM is a better target than React for code that a coding agent writes.

## The same app, built by an agent on each starter

|                                       |     Vanilla |                 React | Difference |
| ------------------------------------- | ----------: | --------------------: | ---------- |
| Hidden checks passed, all three steps | 4 of 4 runs |           4 of 4 runs | same       |
| Lines the agent wrote                 |       1,307 |                 1,729 | 24% fewer  |
| Output tokens the agent spent         |       64.2k |                 71.7k | 10% fewer  |
| Cost per finished app                 |       $1.51 |                 $1.65 | 9% less    |
| JavaScript shipped, gzipped\*         |     10.7 KB |               76.4 KB | 86% less   |
| Time until ready on a cold load\*     |      143 ms |                199 ms | 28% sooner |
| Typing delay on a slowed CPU          |     29.8 ms |               29.5 ms | same       |
| Memory in use (JavaScript heap)       |      3.1 MB |                4.4 MB | 29% less   |
| Packages to install                   |           0 |          112 (132 MB) |            |
| Build step                            |        none | Vite + React Compiler |            |

Medians of four runs per starter: a fresh Claude Sonnet 5.5 agent built a shared panel editor,
then made two changes, against hidden tests. It is one small app, and these are the rows that
matter most to the bet. A [full-sized app](docs/comparison.md#full-sized-apps) has not been
compared yet. [Every measure, every run, where React did better, and the limits](docs/comparison.md).

\* The benchmark bundled and minified the vanilla app before the browser measurements. Served
unbundled, as this starter ships, the same four apps send a median of 32.6 KB of gzipped
JavaScript in 14 to 28 files, which is 57% less than React. A later
[pilot](https://github.com/clocksmith/gamma/blob/4b19454a27344829a5a9e1be491a31977ed2cd09/projects/ui_default_bench/stage2/pilots/unbundled/README.md)
timed them unbundled on the same machine: ready in 160 ms, against 154 ms bundled and 211 ms for
React.

## What the code looks like

A counter. `el()` creates the elements once. The click changes the signal, and the binding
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
[task app](example/src/app) is the larger example: account switching, async state, retry behavior,
and teardown.

To run both on your machine, clone the repo and start the included server. Nothing to install:

```sh
git clone https://github.com/clocksmith/vanilla-web-starter.git
cd vanilla-web-starter
node tool/serve.mjs
```

Then open `http://127.0.0.1:4173/example/counter/` for the counter or
`http://127.0.0.1:4173/example/` for the task app.

## The usual reasons to pick React

| Reason to pick React                             | What the comparison found                                                                                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It manages updates and cleanup, so nothing leaks | Neither app gained a DOM node or listener over the timing run. Here a `Scope` does it.                                                                        |
| A virtual DOM keeps the UI fast                  | Typing delay was the same. Vanilla was ready 56 ms sooner.                                                                                                    |
| The team and the models already know it          | They know the web platform too: this is standard Web APIs, documented on MDN. Agents new to this starter passed every hidden check and wrote 24% fewer lines. |
| Components keep code organized                   | Controls here are plain functions returning `{ element, update }`.                                                                                            |
| Component libraries                              | `packages/ui` is one: accessible controls with in-place updates. Anything that returns a DOM element works with it.                                           |
| Server rendering                                 | Any server can send the HTML, and there is no hydration step to match. This starter leaves that to the server.                                                |
| A hiring pool                                    | It is JavaScript and the DOM. Anyone who can read React can read this.                                                                                        |

[The full reasoning, every measure and the limits](docs/comparison.md).

## Docs

- [Guide](docs/guide.md): run it, the packages, controls, and using it from another app.
- [Comparison](docs/comparison.md): method, every number, limits.
- [Architecture](docs/architecture.md): ownership and lifecycle rules.

## Influences

- Greg Marshall’s [`marshallworks/ultimate-web`](https://github.com/marshallworks/ultimate-web) and
  [`marshallworks/7GUIs`](https://github.com/marshallworks/7GUIs) showed that returning real
  `HTMLElement` nodes, with no build step and no virtual DOM, covers standard GUI tasks cleanly.
  This starter builds on that premise.
- [Lit](https://lit.dev/docs/components/rendering/) also updates real DOM with no virtual DOM. It
  is the closest point of comparison; this starter uses explicit bindings where Lit uses a
  template renderer.

This is not [Blink.new’s starter](https://blink.new/p/simple-html-js-css-web-app-starter-8e7hn54m),
which currently goes by a similar name. The two are unrelated.

[More on these, and other related work](docs/guide.md#influences).

## License

[MIT](LICENSE)
