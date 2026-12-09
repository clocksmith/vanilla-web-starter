# Architecture contract

**Status:** Canonical ownership, imperative DOM runtime, and lifecycle contract for
`vanilla-web-starter`. Zero dependencies, zero `package.json`, zero build step, no TypeScript compiler,
no JSX, no virtual DOM, and no hooks.

## Enforced ownership

The current example does not use the reserved Application or Services layers. The boundary
checker already defines their import rules for apps that add them later.

| Boundary                 | Path                                                              | Allowed responsibility                                                        |
| ------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Core utilities           | `packages/core/src/`                                              | Sessions, failures, diagnostics, stores, history. No DOM or framework APIs    |
| DOM runtime              | `packages/dom/src/`                                               | Imperative DOM builders, `setChildren`, `keyedList`, `Scope`, `signals`       |
| Design system            | `packages/ui/`, `example/src/design_system/`                      | Visual tokens, layout, accessible controls with `.update()` handles; branding |
| Domain                   | `example/src/features/*/domain/`                                  | Pure models and state rules. No DOM, no platform APIs                         |
| Application (reserved)   | `example/src/features/*/application/`, `example/src/application/` | Business operations over domain rules, never concrete adapters                |
| Infrastructure           | `example/src/features/*/infrastructure/`                          | API adapters, persistence, repository reconciliation                          |
| Services (reserved)      | `example/src/services/`                                           | Service clients and modules supplied to the app (`.js`/`.mjs`)                |
| App controls             | `example/src/controls/`, `example/src/features/*/controls/`       | Controls only this app needs, built with `el`, with their own stylesheets     |
| Presentation             | `example/src/features/*/presentation/`                            | Scoped screens composing `ui` controls and updating existing nodes   |
| Composition              | `example/src/app/`, `example/src/main.mjs`                        | Service creation, repository scoping, `SessionGate`, routing, root `mount()`  |
| Localization             | `example/src/l10n/`                                               | Labels and safe failure-to-text mapping                                       |

| Layer          | May import                                                                 | Checked `dom` symbols / External packages                                             |
| -------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| core           | core                                                                       | none                                                                                  |
| dom            | dom                                                                        | none                                                                                  |
| ui             | dom, ui                                                                    | any `dom` symbol; no external packages                                                |
| domain         | core, domain                                                               | none                                                                                  |
| application    | core, domain, application                                                  | none                                                                                  |
| infrastructure | core, domain, infrastructure, services                                     | none                                                                                  |
| presentation   | core, dom, ui, domain, application, presentation, controls, services, l10n | `createEmitter`, `createSignal`, `keyedList`, `setChildren`, `shallowEqual`           |
| composition    | everything                                                                 | `createEmitter`, `createScope`, `createSignal`, `createSlot`, `mount`, `setChildren`, `shallowEqual` |
| controls       | dom, ui, controls                                                          | any `dom` symbol; markup allowed                                                      |
| services       | core, services                                                             | none; platform globals allowed                                                        |
| design         | ui, design                                                                 | none                                                                                  |
| l10n           | core, l10n                                                                 | none                                                                                  |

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
- **Boundary & zero-dep checks:** `tool/check_boundaries.mjs` rejects any `package.json`, `package-lock.json`, `node_modules`, external/bare package specifier, or private cross-package import past `index.mjs`/`testing.mjs`, tracks lexical scope for platform globals, enforces `domSymbols`, blocks imperative DOM HTML/style/class mutation outside `packages/ui` and `controls`, and keeps stylesheets owned by `packages/ui/styles.css` with no `<style>` or `style=` attributes in `example/index.html`.
