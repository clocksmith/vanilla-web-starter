# Vanilla Web starter

When working inside Deco, follow [the workspace operating rules](../AGENTS.md).
This file adds repository-specific guidance; standalone checkouts use it directly.

Build zero-dependency packages `@vanilla-web-starter/core`, `@vanilla-web-starter/dom`, and
`@vanilla-web-starter/ui`, plus a runnable example that consumes only their public entries. Keep
ownership and lifecycle boundaries strict and free of external runtime libraries, JSX, virtual DOM,
and hooks.

## Architecture

- Follow the ownership and lifecycle rules in the [architecture contract](docs/architecture.md)
  and the DOM runtime inventory in the [README](README.md).
- `packages/core` is plain TypeScript: session lifecycle, typed failures, safe diagnostics, a
  store, load-then-follow and undo history.
- `packages/dom` is the zero-dependency imperative DOM and cleanup-scope runtime. Keep runtime
  dependencies at zero.
- `packages/ui` contains tokens, layout, and accessible controls with in-place `.update()` handles
  built on `@vanilla-web-starter/dom`.
- The example owns task models, repository reconciliation, scoped composition, `SessionGate`,
  navigation, and root `mount()` in `example/src/main.ts`.

## Building an app on this starter

The task example shows the patterns. To start a different app, replace `example/src/features/tasks`
and `example/src/app`, keep `example/src/main.ts` mounting one root, and replace
`example/test/smoke.mjs` with the new app's steps. The session layer (`SessionCoordinator`,
`SessionGate`) is for apps with accounts; an app without accounts deletes it.

Where code goes:

| What                                                         | Where                                               |
| ------------------------------------------------------------ | --------------------------------------------------- |
| A service client or module handed to the app, plain JS or TS | `example/src/services/`                             |
| State, rules and stores with no DOM                          | `features/<name>/domain`, `application`             |
| Adapters over services                                       | `features/<name>/infrastructure`                    |
| A control only this app needs, with its stylesheet           | `example/src/controls/`, `features/<name>/controls` |
| Screens: read stores, compose controls                       | `features/<name>/presentation`                      |
| A control any app could use                                  | `packages/ui`                                       |

Screens do not create elements; controls do. A control takes props and callbacks and returns
`{ element, update }`. It never holds a service, a store or app state, and the app is never one big
control: state and rules live in `domain`, and a screen in `presentation` connects them to controls.
Do not put app-specific controls in `packages/ui`.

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
  `createEmitter<Change>()` with `scope.subscribe(emitter.subscribe, (change) => ...)`, and reach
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

## Validation

- `tool/architecture.json` defines checked ownership; `docs/architecture.md` owns the component
  map and lifecycle rules.
- Run the touched package's tests (`npx vitest run packages/core`, `packages/dom`, `packages/ui`,
  `example` or `tool`); reserve the full `tool/check.sh` for releases and cross-package or `tool/`
  changes. `npm run check:quick` is the gate without packing, the production build and the browser.
- The gate prints one line per step and names the step that failed. A boundary error names the
  layers and their paths; move the file, do not edit `tool/architecture.json` to excuse it.
- `tool/smoke_browser.mjs` checks any app (clean load, no horizontal overflow, Tab order) and then
  runs `example/test/smoke.mjs`. Do not rewrite the tool; write the app's steps. They must operate
  the app: drive each thing a person can do at least once, including the awkward orders (type while
  data arrives, switch away and back), and check what the page shows. jsdom tests do not show
  focus, scroll or timing faults; this is the only gate step that does.
- Modules in `example/src/services/` are used as given: do not edit or reformat them.
- Formatting covers only the paths named in `.prettierignore`.
- Rebuild (`npm run build`) after changing a package before running the example or its tests.
- Add meaningful tests for lifecycle races, stale responses, cleanup and component interaction.
- Preserve unrelated files. Use plain language and no emojis. Do not publish or deploy without
  user direction.
