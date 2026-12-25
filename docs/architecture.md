# Architecture contract

**Status:** Canonical ownership, imperative DOM runtime, and lifecycle contract for
`vanilla-web-starter`. Zero dependencies, zero `package.json`, zero build step, no TypeScript compiler,
no JSX, no virtual DOM, and no hooks.

## Enforced ownership

The current example does not use the reserved Application or Services layers. The boundary
checker already defines their import rules for apps that add them later.

| Boundary               | Path                                                              | Allowed responsibility                                                        |
| ---------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Core utilities         | `packages/core/src/`                                              | Sessions, failures, diagnostics, stores, history. No DOM or framework APIs    |
| DOM runtime            | `packages/dom/src/`                                               | Imperative DOM builders, `setChildren`, `keyedList`, `Scope`, `signals`       |
| Design system          | `packages/ui/`, `example/src/design_system/`                      | Visual tokens, layout, accessible controls with `.update()` handles; branding |
| Domain                 | `example/src/features/*/domain/`                                  | Pure models and state rules. No DOM, no platform APIs                         |
| Application (reserved) | `example/src/features/*/application/`, `example/src/application/` | Business operations over domain rules, never concrete adapters                |
| Infrastructure         | `example/src/features/*/infrastructure/`                          | API adapters, persistence, repository reconciliation                          |
| Services (reserved)    | `example/src/services/`                                           | Service clients and modules supplied to the app (`.js`/`.mjs`)                |
| App controls           | `example/src/controls/`, `example/src/features/*/controls/`       | Controls only this app needs, built with `el`, with their own stylesheets     |
| Presentation           | `example/src/features/*/presentation/`                            | Scoped screens composing `ui` controls and updating existing nodes            |
| Composition            | `example/src/app/`, `example/src/main.mjs`                        | Service creation, repository scoping, `SessionGate`, routing, root `mount()`  |
| Localization           | `example/src/l10n/`                                               | Labels and safe failure-to-text mapping                                       |

| Layer          | May import                                                                 | Checked `dom` symbols / External packages                                                            |
| -------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| core           | core                                                                       | none                                                                                                 |
| dom            | dom                                                                        | none                                                                                                 |
| ui             | dom, ui                                                                    | any `dom` symbol; no external packages                                                               |
| domain         | core, domain                                                               | none                                                                                                 |
| application    | core, domain, application                                                  | none                                                                                                 |
| infrastructure | core, domain, infrastructure, services                                     | none                                                                                                 |
| presentation   | core, dom, ui, domain, application, presentation, controls, services, l10n | `createEmitter`, `createSignal`, `keyedList`, `setChildren`, `shallowEqual`                          |
| composition    | everything                                                                 | `createEmitter`, `createScope`, `createSignal`, `createSlot`, `mount`, `setChildren`, `shallowEqual` |
| controls       | dom, ui, controls                                                          | any `dom` symbol; markup allowed                                                                     |
| services       | core, services                                                             | none; platform globals allowed                                                                       |
| design         | ui, design                                                                 | none                                                                                                 |
| l10n           | core, l10n                                                                 | none                                                                                                 |

## Composition plugins

The [production plugin contract](guide.md#production-plugin-contract) owns the auth, persistence,
transport and recovery adapters. `example/src/app/StarterRoot.mjs` selects their implementations
once. Core and UI do not import service adapters. Feature infrastructure owns payload validation and
reconciliation; a production backend owns authorization and its durable database. Guest mode keeps
the same lifetime boundary; memory mode keeps the same persistence contract; HTTP mode keeps the
same repository contract. The local sample app cannot prove production authentication.

## Lifecycle and session rules

- **Session boundary:** `SessionCoordinator` owns account identity and revokes expired handles
  synchronously on account switch or sign-out.
- **SessionGate:** Disposes the previous child `Scope` and replaces the slot on every session key
  change, tearing down all private state (local drafts, route state, repositories, listeners)
  deterministically on every switch.
- **Presentation guards:** Repository snapshots check `raw?.sessionKey === session.key` so one
  account can never render another's state, and repositories check `session.isActive` after every
  async transition.
- **Scope & DOM guarantees:** `Scope` owns event listeners, store subscriptions (re-checking disposal immediately after `register()`), `timeout`, `interval`, `raf`, and `AbortSignal`. Signal updates run through a single cycle-guarded drain so feedback loops throw cleanly without poisoning subsequent updates. `mount()` and `unmount()` always clear the mount container even when cleanup throws. `setChildren` removes unretained nodes first and does not detach children it leaves in place (including content retained during `AsyncContent` loading transitions), but a reorder can move nodes and drop focus; `keyedList` updates retained rows, disposes removed rows, and uses a state-preserving move or best-effort focus and selection restoration on reorder; interactive controls mutate existing DOM inputs in place (`setInputValue`) instead of recreating them; `svg()` constructs elements in `SVG_NS`.
- **State to DOM:** Views are built once and kept current with `scope.bind(store, select, apply)`, one binding per slice shown, or with change events from `createEmitter()` and a targeted update of the one row or cell. No shared render function enumerates the views.
- **Boundary & zero-dep checks:** `tool/check_boundaries.mjs` rejects any `package.json`, `package-lock.json`, `node_modules`, external/bare package specifier, or private cross-package import past `index.mjs`/`testing.mjs`, tracks lexical scope for platform globals, enforces `domSymbols`, blocks element creation and HTML/style/class mutation outside `packages/dom`, `packages/ui` and `controls`, and refuses `addEventListener` (except on an abort signal) and assignments such as `node.onclick = f` outside `packages/dom`, `packages/core`, infrastructure and services, because a `Scope` owns every other listener. Every HTML page must load its code and styles from files in this repository: inline scripts, import maps, `on…=` handlers, `<style>` and `style=` are refused.

## How views update and clean up

### Update only what changed

The [counter](../example/src/controls/Counter.mjs) builds its button and output once. The button
changes the count; only the output’s text is updated. Here is the binding from that example:

```js
scope.bind(
  count,
  (n) => n,
  (n) => {
    value.textContent = String(n);
  },
);
```

The second argument selects what the output needs. The last argument applies it now and again
when that selection changes. Disposing the scope stops the binding. If an apply throws, the
binding tears down its subscription and propagates the error. Use `scope.bindScoped` if an
apply starts work that must be replaced: its third argument is a child scope for that update,
and it may return a disposer. Both are cleaned up before the next changed selection or when
the binding ends. Reentrant notifications finish the current apply before applying the newest
selection.

### Keep a row when it moves

The [task list](../example/src/features/tasks/presentation/TaskScreens.mjs) gives each row a
key: the task ID. Its binding calls `rows.update(tasks)` with the current order. If task A moves
below task B, the list moves A’s existing row rather than building a new one. If A is deleted,
the list removes that row and disposes its resources. The screen registers `rows.dispose()`
with its own scope so the list also cleans up when the screen closes.

### Stop updates when a view goes away

On account switch, [SessionGate](../example/src/app/SessionGate.mjs) removes the previous view
and disposes its child scope before creating the next one. The old account’s draft belongs to
that removed screen. Its registered listeners and subscriptions stop with it instead of
continuing to feed the new view.

### DOM and lifecycle reference

`packages/dom` builds and updates real browser DOM nodes directly, paired with explicit cleanup
scopes:

- `el(tag, props, ...children)` / `svg(tag, props, ...children)` / `createSlot()` / `fragment()` / `nextId()` — build real HTML/SVG elements with attributes, CSS custom properties, datasets, and listeners.
- `setChildren(parent, ...children)` / `setAttr()` / `setStyle()` / `setInputValue()` — update attributes, styles, values, or children on existing nodes. Retaining a child in place avoids detaching it; reordering children can move a focused node and drop focus.
- `keyedList(container, keyOf, createRow)` — updates retained rows and disposes removed rows. Duplicate keys are refused before mutation, all removed row disposers run even when one throws, and reordering uses the browser's state-preserving move on connected parents when available; otherwise it attempts to restore focus and text selection.
- `createScope()` — hierarchical teardown (`onCleanup`, `listen`, `subscribe`, `child`, `dispose`) to release registered listeners, timers, and store subscriptions at teardown.
- `createSignal(initial)` / `batch(fn)` — minimal observable values with batched signal notification. Core's `createStore` is a separate synchronous store: each changed set notifies immediately, even in a DOM `batch`; neither requires the other.
- `scope.bind(store, select, apply, equals?)` — keeps existing DOM in step with one slice of a store: applies now, again only when the selection changes, and stops with the scope. Each view binds what it shows, so no shared render function has to remember every view. `shallowEqual` is the comparison for selections that build an array or object.
- `createEmitter()` — change events for updates that are not a single value; `scope.subscribe(emitter.subscribe, listener)` passes the event through. `keyedList(...).get(key)` returns one live row for a targeted update.
- `mount(container, (scope) => node)` — mounts an imperative root view and returns `{ unmount }`.
- `packages/dom/src/testing.mjs` — `render()` and `cleanup()` test helpers for browser tests.
