# Architecture contract

**Status:** Canonical ownership, imperative DOM runtime, and lifecycle contract for
`vanilla-web-starter`. Zero external runtime dependencies, no JSX, no virtual DOM, and no hooks.

## Enforced ownership

| Boundary                 | Path                                                                   | Allowed responsibility                                                        |
| ------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Core utilities           | `packages/core/src/`                                                   | Sessions, failures, diagnostics. No DOM or framework APIs                     |
| DOM runtime              | `packages/dom/src/`                                                    | Imperative DOM builders, `setChildren`, `keyedList`, `Scope`, `signals`       |
| Design system            | `packages/ui/`, `example/src/design_system/`                           | Visual tokens, layout, accessible controls with `.update()` handles; branding |
| Domain                   | `example/src/features/*/domain/`                                       | Types and repository contracts. No DOM, no platform APIs                      |
| Application, when needed | `example/src/features/*/application/`, `example/src/application/`      | Business operations over domain contracts, never concrete adapters            |
| Infrastructure           | `example/src/features/*/infrastructure/`                               | API adapters, persistence, repository reconciliation                          |
| Services                 | `example/src/services/`                                                | Service clients and modules supplied to the app, plain JS or TS               |
| App controls             | `example/src/controls/`, `example/src/features/*/controls/`            | Controls only this app needs, built with `el`, with their own stylesheets     |
| Presentation             | `example/src/features/*/presentation/`                                 | Scoped imperative screens projecting repository snapshots and `ui` controls   |
| Composition              | `example/src/app/`, `example/src/main.ts`, `example/src/vite-env.d.ts` | Service creation, repository scoping, `SessionGate`, routing, root `mount()`  |
| Localization             | `example/src/l10n/`                                                    | Labels and safe failure-to-text mapping                                       |

| Layer          | May import                                                                 | Checked `dom` symbols / External packages                                                                               |
| -------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| core           | core                                                                       | none                                                                                                                    |
| dom            | dom                                                                        | none                                                                                                                    |
| ui             | dom, ui                                                                    | any `dom` symbol; no external packages                                                                                  |
| domain         | core, domain                                                               | none                                                                                                                    |
| application    | core, domain, application                                                  | none                                                                                                                    |
| infrastructure | core, domain, infrastructure                                               | none                                                                                                                    |
| presentation   | core, dom, ui, domain, application, presentation, controls, services, l10n | `DomChild`, `Scope`, `Readable`, `Emitter`, `createEmitter`, `createSignal`, `keyedList`, `setChildren`, `shallowEqual` |
| composition    | everything                                                                 | `DomChild`, `Scope`, `createScope`, `createSignal`, `createSlot`, `mount`, `setChildren`                                |
| controls       | dom, ui, controls                                                          | any `dom` symbol; markup allowed                                                                                        |
| services       | core, services                                                             | none; platform globals allowed                                                                                          |
| design         | ui, design                                                                 | none                                                                                                                    |
| l10n           | core, l10n                                                                 | none                                                                                                                    |

## Lifecycle and session rules

- **Session boundary:** `SessionCoordinator` owns account identity and revokes expired handles
  synchronously on account switch or sign-out.
- **SessionGate:** Disposes the previous child `Scope` and replaces the slot on every session key
  change, tearing down all private state (local drafts, route state, repositories, listeners)
  deterministically on every switch.
- **Presentation guards:** Repository snapshots check `raw?.sessionKey === session.key` so one
  account can never render another's state, and repositories check `session.isActive` after every
  async boundary.
- **Scope & DOM guarantees:** `Scope` owns event listeners, store subscriptions (re-checking disposal immediately after `register()`), `timeout`, `interval`, `raf`, and `AbortSignal`. Signal updates run through a single cycle-guarded drain so feedback loops throw cleanly without poisoning subsequent updates. `mount()` and `unmount()` always clear the mount container even when cleanup throws. `setChildren` removes unretained nodes first and keeps surviving child nodes attached so active focus survives updates (including `AsyncContent` loading transitions); `keyedList` updates surviving rows in place and disposes removed ones; interactive controls mutate existing DOM inputs in place (`setInputValue`) instead of recreating them; `svg()` constructs elements in `SVG_NS`.
- **State to DOM:** Views are built once and kept current with `scope.bind(store, select, apply)`, one binding per slice shown, or with typed change events from `createEmitter` and a targeted update of the one row or cell. No shared render function enumerates the views.
- **Boundary & style checks:** `tool/check_boundaries.mjs` tracks lexical scope for platform globals (so parameter shadowing in one function never masks globals elsewhere and `globalThis` / unbound `self` are caught), enforces `domSymbols` uniformly across static, dynamic, namespace, re-export, and `import()` type forms, blocks imperative DOM HTML/style/class mutation outside `packages/ui`, and keeps stylesheets owned by `packages/ui/styles.css` with no `<style>` or `style=` attributes in `example/index.html`.
