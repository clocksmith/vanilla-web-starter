# Vanilla Web starter

Build a browser app with plain JavaScript, zero dependencies, and no install or build step.
It is also a bet: plain DOM is a better target than React for code that a coding agent writes.

To run it, add controls or use it from another app, read the [guide](docs/guide.md).

## What the code looks like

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
- **Less to generate.** For the same passing app the agent wrote 24% fewer lines and 11% fewer
  output tokens than it did with React. _Measured on one app, four runs each._
- **Less code ships.** _Measured on one app: 65.7 KB less gzipped JavaScript._

The case against is real. Every model has seen far more React than it has seen `el()` and
`scope.bind`, so an agent has to learn this starter from the repository. React also brings
component libraries, server rendering and a hiring pool that this starter does not.

## How it compares with React

We ran one controlled comparison with the
[React starter](https://github.com/clocksmith/react-starter), which uses React Compiler. The task:
build a shared panel editor, then make two requested changes. At each step, a fresh
Claude Sonnet 5.5 agent picked up the submitted code without seeing the previous agent’s
conversation. Hidden automated tests decided whether a run could move on: 66 checks after the
build, 84 after the first change, and 94 after the second. All four runs of each starter passed
all three steps.

Four runs per starter. We list the numbers; judge the differences yourself.



The 75th percentile is taken across the four runs, so it sits close to the second-highest run.

- **Same app, less generated.** Across the three steps the agent wrote 1,263 to 1,348 lines for
  vanilla and 1,645 to 1,804 for React, and 59.6k to 69.3k output tokens against 68.2k to 76.9k.
  Vanilla was cheaper in three of the four matched pairs.
- **Less ships.** The 65.7 KB gap in gzipped JavaScript stayed the same while each app grew by
  1.2 KB across the two changes. That points to a fixed cost of React’s runtime, so it matters
  less as an app grows.
- **Ready sooner, types the same.** Vanilla’s cold-load times (132 to 163 ms) and React’s
  (181 to 204 ms) did not overlap. Typing delay was within half a millisecond.
- **React rendered fewer DOM nodes** for the same app, by about 7%.

Hold these against the result:

- The benchmark bundled and minified the vanilla app with esbuild before measuring it. This
  starter has no build step. Served as it is, the task example is 32 module requests and 112 KB of
  JavaScript (37 KB if the host gzips each file). The included dev server does not compress.
- Vanilla was timed first in every pair, so an effect of order cannot be ruled out.
- One model, one app, desktop Chromium, and four runs per starter. The agent’s working time was
  recorded on a machine under other load.
- Every model has seen far more React than this starter, and both still passed every check. The
  study does not show which one an agent gets wrong more often.
- An [earlier round](https://github.com/clocksmith/gamma/blob/218562e48e7626ccd5cd86385a2b9bb93e80913c/projects/ui_default_bench/stage1/RESULT.md)
  on a different task went worse for us. That week’s plain JavaScript starter passed the first
  step in 0 of 3 runs and React in 3 of 3. No React run finished all three steps, and the
  TypeScript and Vite version this starter replaced finished 1 of 3. Three runs cannot separate
  the starters.

Choose React when you need its component libraries, server rendering or a framework built on it,
or when your team already works in React or shares code with React Native.

[Method and the thresholds set before the run](https://github.com/clocksmith/gamma/blob/3d2f628a8a3f5b03d7c373d5c538bdc12e09bbf5/projects/ui_default_bench/stage2/RESULT.md) ·
[every run’s numbers](https://github.com/clocksmith/gamma/blob/2703df060206841d786820cbe613f3403002241f/projects/ui_default_bench/stage2/RUN-STATS.md)

A [second comparison](https://github.com/clocksmith/gamma/tree/main/projects/ui_default_bench/stage3) on a new task is set up and has not run.

## License

[MIT](LICENSE)
