# Vanilla Web starter

Build zero-dependency plain JavaScript ES-module (`.mjs`) packages `packages/core`, `packages/dom`,
and `packages/ui`, plus a runnable `example/` app that consumes only their public `.mjs` entries.
There is no `package.json`, no `node_modules`, no bundler, and no TypeScript. Keep ownership and
lifecycle boundaries strict and free of external dependencies, JSX, virtual DOM, and hooks.

## Architecture

- Follow the ownership and lifecycle rules in the [architecture contract](docs/architecture.md)
  and the DOM runtime inventory in the [guide](docs/guide.md#repository-map).
- `packages/core/src/` is plain ES modules: session lifecycle, failures, diagnostics, a store,
  load-then-follow and undo history.
- `packages/dom/src/` is the zero-dependency imperative DOM and cleanup-scope runtime.
- `packages/ui/src/` contains tokens, layout, and accessible controls with in-place `.update()` handles
  built on `packages/dom/src/index.mjs`.
- The example owns task models, repository reconciliation, scoped composition, `SessionGate`,
  navigation, and root `mount()` in `example/src/main.mjs`.

## Building an app on this starter

The task example shows the patterns. To start a different app, replace `example/src/features/tasks`
and `example/src/app`, keep `example/src/main.mjs` mounting one root, and replace
`example/test/smoke.mjs` with the new app's steps. Keep the production-template auth, persistence, transport and recovery contracts included.
An app without accounts uses guest mode and still retains the revocable lifetime.
See [plugin contract](docs/guide.md#production-plugin-contract); demo identities/storage are not production security.

Where code goes:

| What                                                    | Where                                                     |
| ------------------------------------------------------- | --------------------------------------------------------- |
| A service client or module handed to the app (reserved) | `example/src/services/`                                   |
| State, rules and stores with no DOM                     | `features/<name>/domain`                                  |
| Use cases over domain rules (reserved)                  | `features/<name>/application`, `example/src/application/` |
| Adapters over services                                  | `features/<name>/infrastructure`                          |
| A control only this app needs, with its stylesheet      | `example/src/controls/`, `features/<name>/controls`       |
| Screens: read stores, compose controls                  | `features/<name>/presentation`                            |
| A control any app could use                             | `packages/ui/src/`                                        |

The current example has no Services or Application directory. Add these reserved layers only
when an app needs a supplied service client or a separate use case layer.

Screens do not create elements; controls do. A control takes props and callbacks and returns
`{ element, update }`. It never holds a service, a store or app state, and the app is never one big
control: state and rules live in `domain`, and a screen in `presentation` connects them to controls.
Do not put app-specific controls in `packages/ui/src/`.

Read [packages/ui/README.md](packages/ui/README.md) before writing a control: it lists what each
control renders, so you can tell whether it fits. The package has a text field, a composer (textarea with a
submit key that is safe during IME composition), a toggle group, a status readout, a selectable
list, a log that follows the bottom without moving a reader who scrolled up, an editable ARIA grid
with keyboard navigation, a split layout, buttons, notices and loading/error content. Each returns
`{ element, update(props) }` and updates its DOM in place.

From state to DOM:

- Build the DOM once. A store is anything with `get()` and `subscribe(listener)`; `createSignal`
  is one. For each thing on screen that shows state, call
  `scope.bind(store, select, apply)`. It applies now, again only when the selected value changes,
  and stops with the scope. A new view that reads existing state adds one `bind`; it never extends
  a shared render function. Pass `shallowEqual` when `select` builds an array or object.
- For changes that are not a value ("row 7 changed", "message ended"), use
  `createEmitter()` with `scope.subscribe(emitter.subscribe, (change) => ...)`, and reach
  the one row through `keyedList(...).get(key)` or a control's own targeted method (`setCell`,
  `appendText`).
- Never rebuild a node that can hold focus, a caret, a selection, an IME composition or a scroll
  position. Update it in place (`setInputValue`, `setChildren`, `followBottom`).
- Everything that outlives a call belongs to a `Scope`: `scope.listen`, `scope.subscribe`,
  `scope.bind`, `scope.timeout`, `scope.raf`, `scope.child()`. Dispose the child scope of anything
  you remove.
- After every `await`, check `scope.disposed` (or pass `scope.signal`) before touching state or
  DOM, and ignore a response that is no longer the latest one asked for.
- When a service both loads a snapshot and sends events, use `followAfterLoad` from `core`: it
  subscribes first, holds events until the snapshot arrives, then applies them in order, and
  ignores everything after `stop()`.
- State with no DOM lives in a `createStore` from `core` (the domain layer may not import the DOM
  runtime); `scope.bind` reads it the same way it reads a signal.
- `createHistory` in `core` keeps undo and redo order; a step can be a group of edits.
- Keep one record per thing, under one key, however many sources report on it. A request the app
  sent and the same item arriving later in a list from the service are one record: when the list
  arrives, match by key and update the record you hold. Every row, count, badge and total is then
  derived from that one collection. A count kept beside the rows, or computed from a different
  list than the rows, will disagree with them after the next reload.
- An action on an item must work whoever created it: this page, an earlier visit, or another
  client. Take what the action needs from the service's record, not from memory of having made it.

## Validation

- `tool/architecture.json` defines checked ownership; `docs/architecture.md` owns the component
  map and lifecycle rules.
- Run `bash tool/check.sh --quick` while iterating (`check_syntax.mjs`, `check_boundaries.mjs`,
  `check_types.mjs` and the `node --test` suites), and `bash tool/check.sh` for the full gate including `tool/test_browser.mjs`,
  `tool/test/smoke_selftest.mjs`, and `tool/smoke_browser.mjs` in real headless Chromium.
- `types/` is an optional mirror of `.d.mts` declarations for projects that type-check their own
  code ([types/README.md](types/README.md)). Nothing here imports it and it is the only place a
  declaration file may live. When a package's exports or signatures change, edit the matching file
  in the same commit; `tool/check_types.mjs` fails on a missing or left-over export name.
- `node_modules/`, `package.json`, and external imports are rejected by `tool/check_boundaries.mjs`.
  Move mislayered files rather than editing `tool/architecture.json` to excuse a violation.
- `tool/smoke_browser.mjs` checks any app (clean load, no horizontal overflow, Tab order) and then
  runs `example/test/smoke.mjs`. Do not rewrite the tool; write the app's steps. They must operate
  the app: drive each thing a person can do at least once, including the awkward orders (type while
  data arrives, switch away and back), and check what the page shows.
- Add meaningful tests for lifecycle races, stale responses, cleanup and component interaction.
- Preserve unrelated files. Use plain language and no emojis. Do not publish or deploy without
  user direction.
