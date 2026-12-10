# Vanilla Web starter

Build a browser app with plain JavaScript: zero dependencies, no install, no build step.

Our bet: plain DOM is a better target than React for code that a coding agent writes.

## The same app, built by an agent on each starter

|                                       |     Vanilla |                 React | Difference |
| ------------------------------------- | ----------: | --------------------: | ---------- |
| Hidden checks passed, all three steps | 4 of 4 runs |           4 of 4 runs | same       |
| Lines the agent wrote                 |       1,307 |                 1,729 | 24% fewer  |
| Output tokens the agent spent         |       64.2k |                 71.7k | 10% fewer  |
| Cost per finished app                 |       $1.51 |                 $1.65 | 9% less    |
| JavaScript shipped, gzipped           |     10.7 KB |               76.4 KB | 86% less   |
| Time until ready on a cold load       |      143 ms |                199 ms | 28% sooner |
| Typing delay on a slowed CPU          |     29.8 ms |               29.5 ms | same       |
| Memory in use (JavaScript heap)       |      3.1 MB |                4.4 MB | 29% less   |
| Packages to install                   |           0 |          112 (132 MB) |            |
| Build step                            |        none | Vite + React Compiler |            |

Medians of four runs per starter: a fresh Claude Sonnet 5.5 agent built a shared panel editor,
then made two changes, against hidden tests. It is one small study and these are the rows we care
about most. [Every measure, every run, where React did better, and the limits](docs/comparison.md).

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
node tool/serve.mjs   # needs Node 22
```

Then open `http://127.0.0.1:4173/example/counter/` for the counter or
`http://127.0.0.1:4173/example/` for the task app.

## Why we believe it

| Reason                                                                                   | How far it is backed                    |
| ---------------------------------------------------------------------------------------- | --------------------------------------- |
| **Less to generate.** The agent wrote fewer lines and tokens for the same passing app.   | Measured: one app, four runs each       |
| **Less ships.** No framework runtime goes to the browser.                                | Measured: 65.7 KB less gzipped          |
| **The code that runs is the code that was written.** No compiler or bundler in between.  | True of this repo                       |
| **The whole runtime fits in one read.** The DOM package is 863 lines; all three, ~2,500. | True of this repo                       |
| **Nothing to install and nothing to drift** from the version a model learned.            | True of this repo                       |
| **Checks run in a real browser**, not a simulated DOM.                                   | True of this repo                       |
| **Updates and cleanup are written down**, so an agent makes fewer mistakes.              | A bet: both starters passed every check |

The case against: every model has seen far more React than this starter, and React brings
component libraries, server rendering and a hiring pool that this starter does not.
[The full reasoning](docs/comparison.md#why-plain-dom-when-a-coding-agent-writes-the-code).

## Docs

- [Guide](docs/guide.md): run it, the packages, controls, and using it from another app.
- [Comparison](docs/comparison.md): method, every number, limits.
- [Architecture](docs/architecture.md): ownership and lifecycle rules.

## License

[MIT](LICENSE)
