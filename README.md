# Vanilla Web starter

A production application template in plain JavaScript: zero dependencies, no install, no build step.
Real DOM updates, explicit lifetimes, accessible controls, and replaceable application adapters.

The bet: plain DOM is a better target than React for code that a coding agent writes.

## Run a real application template

```sh
git clone https://github.com/clocksmith/vanilla-web-starter.git
cd vanilla-web-starter
node tool/serve.mjs
```

Open [the task app](http://127.0.0.1:4173/example/). Choose sample account A or B, complete a
task, reload to see saved data, switch accounts to discard the private view, and simulate rejection
or lost responses to exercise recovery. Use sample data only: the included identities are not
credential authentication.

| Plugin         | Included reference                                                             | Replace or turn off                                                                                                    |
| -------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Authentication | Synthetic A/B identities, revocable session handles                            | [Guest mode](http://127.0.0.1:4173/example/?auth=guest) removes sign-in; replace identity adapter with a real provider |
| Persistence    | Account-scoped browser demo records and retry receipts                         | [Memory mode](http://127.0.0.1:4173/example/?persistence=memory) keeps disposable state                                |
| Networking     | Direct task transport and a real same-origin HTTP adapter                      | [HTTP demo](http://127.0.0.1:4173/example/?transport=http) uses the included loopback API                              |
| Recovery       | Session-scoped repository, stale-response rejection, idempotent retry, cleanup | Replace the feature repository, retain its guarantees                                                                  |

All four meet in one [composition function](example/src/app/StarterRoot.mjs). The UI and core do not
pick a service provider, store credentials, or depend on the demo API. Read the [plugin contract](docs/guide.md#production-plugin-contract)
before adopting the template. A real deployment still requires server-side authorization, a secure
authentication provider, a production database, and the corresponding end-to-end tests.

The [counter](http://127.0.0.1:4173/example/counter/) remains a demonstration of the DOM runtime alone.

## The same app, built by an agent on each starter

|                                                  |     Vanilla |                 React | Difference |
| ------------------------------------------------ | ----------: | --------------------: | ---------- |
| Hidden checks passed, all three steps            | 4 of 4 runs |           4 of 4 runs | same       |
| Lines the agent wrote                            |       1,307 |                 1,729 | 24% fewer  |
| Output tokens the agent spent                    |       64.2k |                 71.7k | 10% fewer  |
| Cost per finished app                            |       $1.51 |                 $1.65 | 9% less    |
| JavaScript shipped, unbundled vanilla, gzipped\* |     32.6 KB |               76.4 KB | 57% less   |
| Cold readiness, unbundled pilot\*                |      160 ms |                211 ms | 24% sooner |
| Typing delay on a slowed CPU                     |     29.8 ms |               29.5 ms | same       |
| Memory in use (JavaScript heap)                  |      3.1 MB |                4.4 MB | 29% less   |
| Packages to install                              |           0 |          112 (132 MB) |            |
| Build step                                       |        none | Vite + React Compiler |            |

These are historical measurements against pinned starter versions, not a benchmark of this current template.
Medians of four runs per starter: a fresh Claude Sonnet 5.5 agent built a shared panel editor,
then made two changes, against hidden tests. It is one small app, and these are the rows that
matter most to the bet. A [full-sized app](docs/comparison.md#full-sized-apps) has not been
compared yet. [Every measure, every run, where React did better, and the limits](docs/comparison.md).

\* The sealed benchmark separately bundled and minified vanilla: 10.7 KB gzipped versus
76.4 KB, and cold readiness 143 ms versus 199 ms. Served unbundled, as this template ships,
the same four apps send a median of 32.6 KB of gzipped JavaScript in 14 to 28 files. A later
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
  scope.bind(
    count,
    (n) => n,
    (n) => {
      value.textContent = String(n);
    },
  );

  return el('main', {}, el('h1', {}, 'Counter'), value, ' ', button);
}
```

The [counter source](example/src/controls/Counter.mjs) uses only the DOM package. The
[task app](example/src/app) is the larger example: account switching, async state, retry behavior,
and teardown.

## The usual reasons to pick React

| Reason to pick React                             | What the comparison found                                                                                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| It manages updates and cleanup, so nothing leaks | Neither app gained a DOM node or listener over the timing run. Here a `Scope` does it.                                                                        |
| React manages UI scheduling                      | Typing delay was the same. The bundled vanilla app was ready 56 ms sooner; the unbundled pilot was 51 ms sooner.                                              |
| The team and the models already know it          | They know the web platform too: this is standard Web APIs, documented on MDN. Agents new to this starter passed every hidden check and wrote 24% fewer lines. |
| Components keep code organized                   | Controls here are plain functions returning `{ element, update }`.                                                                                            |
| Component libraries                              | `packages/ui` is one: accessible controls with in-place updates. Anything that returns a DOM element works with it.                                           |
| Server rendering                                 | Any server can send the HTML, and there is no hydration step to match. This starter leaves that to the server.                                                |
| A hiring pool                                    | It is JavaScript and the DOM. Web platform APIs are portable skills; learn the explicit lifetime rules.                                                       |

[The full reasoning, every measure and the limits](docs/comparison.md). React and vanilla tied on
completion rate, agent working time and typing delay; React used fewer DOM nodes. A full-size head-to-head
comparison remains open. The goal is better evidence, not a claim of universal superiority.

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
