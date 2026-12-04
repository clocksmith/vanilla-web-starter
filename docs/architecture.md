# Architecture contract

**Status:** Canonical ownership, DOM runtime and lifecycle contract for `vanilla-web-starter`.
Matches the package shape and guarantees of `react-starter` and `flutter-starter` with zero
external runtime dependencies.

## Enforced ownership

| Boundary                 | Path                                         | Allowed responsibility                                                              |
| ------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------- |
| Core utilities           | `packages/core/src/`                         | Sessions, failures, diagnostics. No DOM or framework APIs                           |
| DOM runtime              | `packages/dom/src/`                          | Keyed patcher, JSX runtime, delegated events, `component(setup)`, Light-DOM bridge  |
| Design system            | `packages/ui/`, `example/src/design_system/` | Visual tokens, layout, controls and accessibility; app branding                     |
| Domain                   | `example/src/features/*/domain/`             | Types and repository contracts. No DOM, no platform APIs                            |
| Application, when needed | `example/src/features/*/application/`        | Business operations over domain contracts, never concrete adapters                  |
| Infrastructure           | `example/src/features/*/infrastructure/`     | API adapters, persistence, repository reconciliation                                |
| Presentation             | `example/src/features/*/presentation/`       | Bindings that project repository snapshots, local drafts, and `ui` compositions     |
| Composition              | `example/src/app/`, `example/src/main.tsx`   | Service creation, providers, the session gate, routing, Light-DOM root registration |
| Localization             | `example/src/l10n/`                          | Labels and safe failure-to-text mapping                                             |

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

`packages/dom` is the canonical home of the DOM runtime. Downstream consumers that vendor a copy
(such as Reploid's `@reploid/poolday-dom`) must record their upstream commit in their package header
or architecture manifest, land DOM/reconciler bug fixes here with regression tests first, and sync
the verified runtime files downstream.

## Lifecycle and session rules

- **Session boundary:** `SessionCoordinator` owns account identity and revokes expired handles
  synchronously on account switch or sign-out.
- **SessionGate:** Keying the authenticated subtree on `session.key.id` unmounts all private state
  (local drafts, route state, repositories) deterministically on every switch.
- **Presentation guards:** Repository snapshots check `value?.sessionKey === session.key` so one
  account can never render another's state.
- **Dom & event guarantees:** Conditional null/boolean children preserve positional `empty` slots so
  sibling element identity and form control state never shift; keyed lists use longest increasing
  subsequence placement; focused inputs preserve selection ranges; SVG subtrees use `SVG_NS` and
  reset back to HTML inside `<foreignObject>`.
