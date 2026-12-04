# Architecture contract

**Status:** Canonical ownership, imperative DOM runtime, and lifecycle contract for
`vanilla-web-starter`. Matches the package shape and guarantees of `react-starter` and
`flutter-starter` with zero external runtime dependencies, no JSX, no virtual DOM, and no hooks.

## Enforced ownership

| Boundary                 | Path                                         | Allowed responsibility                                                        |
| ------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------- |
| Core utilities           | `packages/core/src/`                         | Sessions, failures, diagnostics. No DOM or framework APIs                     |
| DOM runtime              | `packages/dom/src/`                          | Imperative DOM builders (`el`, `svg`), `setChildren`, `keyedList`, `Scope`    |
| Design system            | `packages/ui/`, `example/src/design_system/` | Visual tokens, layout, accessible controls with `.update()` handles; branding |
| Domain                   | `example/src/features/*/domain/`             | Types and repository contracts. No DOM, no platform APIs                      |
| Application, when needed | `example/src/features/*/application/`        | Business operations over domain contracts, never concrete adapters            |
| Infrastructure           | `example/src/features/*/infrastructure/`     | API adapters, persistence, repository reconciliation                          |
| Presentation             | `example/src/features/*/presentation/`       | Scoped imperative screens projecting repository snapshots and `ui` controls   |
| Composition              | `example/src/app/`, `example/src/main.ts`    | Service creation, repository scoping, `SessionGate`, routing, root `mount()`  |
| Localization             | `example/src/l10n/`                          | Labels and safe failure-to-text mapping                                       |

| Layer          | May import                                             | External packages |
| -------------- | ------------------------------------------------------ | ----------------- |
| core           | core                                                   | none              |
| dom            | dom                                                    | none              |
| ui             | dom, ui                                                | none              |
| domain         | core, domain                                           | none              |
| application    | core, domain, application                              | none              |
| infrastructure | core, domain, infrastructure                           | none              |
| presentation   | core, dom, ui, domain, application, presentation, l10n | none              |
| composition    | everything                                             | none              |
| design         | ui, design                                             | none              |
| l10n           | core, l10n                                             | none              |

## Downstream runtime copies

`packages/dom` is the canonical home of the imperative DOM runtime. Downstream consumers that
vendor a copy (such as Reploid's `@reploid/poolday-dom`) must record their upstream commit in their
manifest (`UPSTREAM.json`), land DOM/lifecycle bug fixes here with regression tests first, and sync
the verified runtime files downstream.

## Lifecycle and session rules

- **Session boundary:** `SessionCoordinator` owns account identity and revokes expired handles
  synchronously on account switch or sign-out.
- **SessionGate:** Disposes the previous child `Scope` and replaces the slot on every session key
  change, tearing down all private state (local drafts, route state, repositories, listeners)
  deterministically on every switch.
- **Presentation guards:** Repository snapshots check `raw?.sessionKey === session.key` so one
  account can never render another's state, and repositories check `session.isActive` after every
  async boundary.
- **DOM & focus guarantees:** `setChildren` keeps unchanged child nodes attached so active focus
  survives updates; `keyedList` updates surviving rows in place; interactive controls mutate
  existing DOM inputs in place (`setInputValue`) instead of recreating them; `svg()` constructs
  elements in `SVG_NS`.
