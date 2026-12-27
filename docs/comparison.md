# Why plain DOM, and when to choose React or Flutter

The [README](../README.md) shows the headline numbers. This page separates current architecture
from historical measurements, and explains the costs and benefits of each approach.

## Architecture, before the benchmark

The three starters solve the same application problem: reusable UI and domain packages, an
example task application, replaceable auth, persistence and transport adapters, and recovery
across session changes. The demo accounts are not production authentication. Choosing vanilla
does not mean foregoing these contracts; it changes how the application is expressed, checked
and delivered.

| Concern | Vanilla Web | React starter | Flutter starter |
| --- | --- | --- | --- |
| Application source | Plain JavaScript ES modules, HTML and CSS | TypeScript, JSX, React 19 | Dart and Flutter widgets |
| Development and delivery | Serve the authored modules; no installation or compilation | npm workspace, TypeScript build, Vite and React Compiler for the web app | Flutter SDK, package resolution, platform-specific compilation |
| UI updates | Explicit selectors, direct DOM identity, scoped cleanup | React reconciliation, hooks and component lifetimes | Widget rebuilds and framework-managed elements; Riverpod in the example |
| Static typing | Optional declaration mirror; syntax, boundary and behavior checks | Strict TypeScript checks parameters, return values and consumer contracts before execution | Dart types and analyzer checks |
| Platform | Browser Web APIs | Browser and npm/React ecosystem | Native Android/iOS and web from one app model |

Companion-source references (pinned independently of the benchmark):
[React e9d9df20](https://github.com/clocksmith/react-starter/tree/e9d9df20fdd5befaf8a5e1dcb30f75c261c31a74)
and [Flutter 7a693dde](https://github.com/clocksmith/flutter-starter/tree/7a693dde2c83cca7db6e168c74b97cb1c804774e).
React's `example/package.json`, `example/vite.config.ts`, and `tsconfig.base.json` establish
the React 19 dependency, compiler integration and strict type checking. Flutter's
`pubspec.yaml`, `example/pubspec.yaml` and `README.md` establish SDK, workspace, Riverpod
composition and device targets. These are source observations, not performance measurements.

The important distinction is the number of transformations and authorities an engineer (or
agent) has to understand to change a running app. In vanilla the module graph is the browser's
module graph. That removes dependency resolution, generated JavaScript and a framework's
rendering abstraction from the normal edit/reload loop. Static files can be deployed on any
compatible HTTP server, and a DOM control is usable without mounting another framework.
React's extra layers buy a mature component model, a compiler and static guarantees; Flutter's
buy a cross-platform UI model and native delivery. Neither is gratuitous on a product that
needs those capabilities.

Plain JavaScript alone does not make a codebase disciplined. This starter enforces 12
ownership layers from [tool/architecture.json](../tool/architecture.json). Domain code cannot
reach the browser or presentation, screen composition cannot create DOM nodes directly,
and shared packages expose public entry modules. The boundary checker rejects unresolved
and external imports, cross-feature imports, private module access and dependency cycles.
The syntax checker rejects TypeScript and JSX in runtime/tool source roots. The declaration
checker compares exported value names, not parameter or return types. The full gate also
executes real Chromium browser tests, including smoke journeys. Architecture and behavior
tests are thus an explicit part of the alternative, not a promise that direct DOM is
inherently safer.

Current implementation size (physical lines in direct `.mjs` files under each package's
`src/` directory, including blank lines and comments; excluding CSS, examples,
declarations, documentation, tests and tools):

| Package | Modules | Lines |
| --- | ---: | ---: |
| core | 6 | 523 |
| dom | 4 | 886 |
| ui | 12 | 1,096 |
| Total | 22 | 2,505 |

The repository's comparison test verifies this inventory and the architecture counts; the
boundary checker rejects package manifests and installed dependencies. These are current local source
facts, not the size of an app or of React or Flutter.

## Why plain DOM when a coding agent writes the code

Frameworks earned their place by saving people typing and by giving a team one way to do things.
An agent types cheaply and rereads the code every time it works. What it needs is code where
nothing happens out of sight. That favors the platform over a framework, for the
reasons below. Each one says how far it is backed.

- **The code that runs is the code that was written.** No compiler, bundler or transpiler sits
  between an edit and the page. An error points at the line the agent wrote, and the loop is save
  and reload. _True of this repo. Its effect on agents is not measured._
- **Updates and cleanup are written down.** `scope.bind` names the node that changes, and a
  `Scope` ends its listeners and subscriptions when the view is removed. In React, when a
  component renders again, when an effect runs and what a closure captured follow rules that are
  not in the file being edited. The bet is that an agent makes fewer mistakes when those rules are
  on the page. _Not shown: both starters passed every hidden check in the comparison below._
- **A small runtime can be inspected directly.** The source inventory above is small enough
  to make reading implementation a practical alternative to recalling an API from training.
  _The size is verified; reading speed and comprehension are not measured._
- **Nothing to install and nothing to drift.** No dependency can change under the app, and none
  can differ from the version a model learned. _True of this repo._
- **Checks run in a real browser.** The DOM, control and example tests drive headless Chromium,
  the engine a visitor has, not a simulated DOM. _True of this repo._
- **Less to generate.** For the same passing app the agent wrote 24% fewer lines and 11% fewer
  output tokens than it did with React. _Measured on one app, four runs each._
- **Less code ships.** _Measured on one app: 65.7 KB less gzipped JavaScript._

The case against is real. React is a familiar target for developers and coding agents:
there are established component libraries, framework conventions, npm interoperability and
server-rendering ecosystems. Strict TypeScript catches incompatible parameter and return
types, missing fields and many invalid state combinations without exercising them first.
Our optional declaration mirror does not prove the JavaScript implementation matches its
signatures. Browser tests and runtime assertions cover behavior, but cannot replace that
static coverage. React's compiler can also reduce routine manual memoization; vanilla
requires developers to decide how values and DOM updates are bound. We have not measured
the effect of familiarity, typing or onboarding on teams.

## How it compares with React

One controlled comparison was run with historical starter revisions: vanilla `b4ec520b`
and React `a93843f2`, which uses React Compiler. The task:
build a shared panel editor, then make two requested changes. At each step, a fresh
Claude Sonnet 5.5 agent picked up the submitted code without seeing the previous agent’s
conversation. Hidden automated tests decided whether a run could move on: 66 checks after the
build, 84 after the first change, and 94 after the second. All four runs of each starter passed
all three steps.

Four runs per starter. The numbers are listed; judge the differences yourself.

| Measure                                                  | Vanilla median |     mean | 75th pct | React median |     mean | 75th pct |
| -------------------------------------------------------- | -------------: | -------: | -------: | -----------: | -------: | -------: |
| **What the agent wrote, whole app (three steps summed)** |                |          |          |              |          |          |
| Output tokens                                            |          64.2k |    64.4k |    67.1k |        71.7k |    72.1k |    73.0k |
| All tokens processed, cached ones included               |          1.33M |    1.48M |    1.51M |        1.82M |    1.71M |    1.97M |
| Lines added                                              |          1,307 |    1,306 |    1,329 |        1,729 |    1,727 |    1,764 |
| Agent turns                                              |             31 |     32.5 |       33 |         35.5 |       35 |     37.8 |
| Agent working time                                       |       15.7 min | 15.8 min | 16.6 min |     15.7 min | 15.9 min | 16.4 min |
| Cost                                                     |          $1.51 |    $1.52 |    $1.56 |        $1.65 |    $1.68 |    $1.71 |
| **What the agent wrote, by step**                        |                |          |          |              |          |          |
| Build: output tokens                                     |          30.1k |    30.6k |    32.0k |        33.2k |    33.3k |    35.8k |
| Build: lines added                                       |            876 |      878 |      898 |        1,155 |    1,154 |    1,192 |
| First change: output tokens                              |          20.9k |    20.9k |    22.0k |        23.5k |    23.0k |    23.9k |
| First change: lines added                                |            264 |      262 |      271 |          328 |      330 |      342 |
| Second change: output tokens                             |          12.9k |    12.8k |    13.2k |        15.7k |    15.8k |    16.5k |
| Second change: lines added                               |            165 |      167 |      172 |          243 |      243 |      257 |
| **What ships, finished app**                             |                |          |          |              |          |          |
| JavaScript, gzipped                                      |        10.7 KB |  10.6 KB |  10.8 KB |      76.4 KB |  76.4 KB |  76.6 KB |
| JavaScript, uncompressed                                 |        27.3 KB |  26.9 KB |  27.4 KB |     244.5 KB | 244.5 KB | 245.0 KB |
| Everything, gzipped                                      |        14.0 KB |  13.4 KB |  14.1 KB |      79.4 KB |  79.4 KB |  79.5 KB |
| **How it runs, finished app**                            |                |          |          |              |          |          |
| Time until ready, cold load                              |       143.4 ms | 145.4 ms | 156.3 ms |     199.2 ms | 195.8 ms | 200.9 ms |
| Typing delay on a slowed CPU, 75th-percentile keystroke  |        29.8 ms |  29.7 ms |  29.9 ms |      29.5 ms |  29.8 ms |  30.0 ms |
| Typing delay on a slowed CPU, 95th-percentile keystroke  |        32.9 ms |  33.0 ms |  33.2 ms |      33.2 ms |  33.2 ms |  33.3 ms |
| JavaScript heap after the timing run                     |        3.10 MB |  3.09 MB |  3.11 MB |      4.37 MB |  4.37 MB |  4.40 MB |
| Event listeners attached                                 |             32 |       32 |       32 |          246 |      246 |      246 |
| DOM nodes                                                |            371 |      382 |      395 |          344 |      340 |      348 |

The 75th percentile is taken across the four runs, so it sits close to the second-highest run.
The study also set thresholds before the run: JavaScript size met its threshold, and cold-load
time and output tokens did not.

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
  starter has no build step. Served unbundled, the four finished vanilla apps send 14 to 28
  JavaScript files: 81 to 120 KB, or 26.0 to 39.6 KB if the host gzips each file (median 32.6 KB,
  against 10.7 KB bundled and React’s 76.4 KB). A later
  [pilot](https://github.com/clocksmith/gamma/blob/4b19454a27344829a5a9e1be491a31977ed2cd09/projects/ui_default_bench/stage2/pilots/unbundled/README.md),
  outside the sealed study, timed them unbundled on the same machine: ready in 160.5 ms, against
  153.6 ms bundled and 210.9 ms for React, 12 runs each. Every extra file is a request, which
  costs more over a real network than on the local machine used here. That was not measured.
  The included dev server does not compress.
- Vanilla was timed first in every pair, so an effect of order cannot be ruled out.
- One model, one app, desktop Chromium, and four runs per starter. The agent’s working time was
  recorded on a machine under other load.
- Every model has seen far more React than this starter, and both still passed every check. The
  study does not show which one an agent gets wrong more often.
- An [earlier round](https://github.com/clocksmith/gamma/blob/218562e48e7626ccd5cd86385a2b9bb93e80913c/projects/ui_default_bench/stage1/RESULT.md)
  on a different task went worse for vanilla. That week’s plain JavaScript starter passed the first
  step in 0 of 3 runs and React in 3 of 3. No React run finished all three steps, and the
  TypeScript and Vite version this starter replaced finished 1 of 3. Three runs cannot separate
  the starters.

Choose vanilla when native browser APIs meet the product's requirements and inspectable,
dependency-free delivery is a priority. Choose React when you need its component libraries,
strict checked application contracts, server rendering or a framework built on it, or when the
app shares code with React Native. Choose Flutter when a native Android/iOS application and a
shared platform UI are genuine requirements. Flutter was not an arm in this benchmark, so
there is no measured comparison with it.

[Method and the thresholds set before the run](https://github.com/clocksmith/gamma/blob/3d2f628a8a3f5b03d7c373d5c538bdc12e09bbf5/projects/ui_default_bench/stage2/RESULT.md) ·
[every run’s numbers](https://github.com/clocksmith/gamma/blob/2703df060206841d786820cbe613f3403002241f/projects/ui_default_bench/stage2/RUN-STATS.md)

A [second comparison](https://github.com/clocksmith/gamma/tree/main/projects/ui_default_bench/stage3) on a new task is set up and has not run.

## Full-sized apps

No controlled comparison has been run on a full-sized app. The panel editor above is about 1,300
lines per run. That is the largest gap in this evidence.

The one record from a real product is Reploid’s Poolday chat. It ran on React for a few days and
was then ported to direct DOM. The builds differ in more than the rendering library, so this is a
record of what shipped, not a comparison.

| Poolday build, after 120 conversation switches |   React | Direct DOM |
| ---------------------------------------------- | ------: | ---------: |
| Event listeners                                |     550 |        357 |
| JavaScript heap                                | 23.7 MB |    18.9 MB |

Neither build’s DOM node count grew across the 120 switches.

[Poolday case study](https://github.com/clocksmith/gamma/blob/4b19454a27344829a5a9e1be491a31977ed2cd09/projects/ui_default_bench/case_study_reploid/README.md)

What a full-sized test needs: an app of that size on both starters, several runs each, and a task
that asks a fresh agent to find and fix a real regression in code it did not write.

