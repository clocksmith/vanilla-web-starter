# Guide

How to run the [Vanilla Web starter](../README.md), what is in it, and how to use it from another
app. The README covers what it is, why, and how it compares with React.

## Run and verify

```sh
node tool/serve.mjs          # serve the counter and task app over HTTP
bash tool/check.sh           # full gate: syntax, boundaries, declarations, Node tests, Chromium tests and smokes
bash tool/check.sh --quick   # syntax, boundaries, declarations, and Node tests (no browser launch)
```

Node 22 runs the verification tools. The development server includes an optional loopback-only synthetic task API. Browsers load `.mjs` files directly over HTTP, with no
dependency installation, build step, or TypeScript compiler required. [Optional declarations](../types/README.md)
are for consumers; the verification gate checks their export names without a TypeScript compiler.
[Starter CI](https://github.com/clocksmith/vanilla-web-starter/actions/workflows/check.yml) runs
headless Chromium. Firefox and Safari are not covered by that gate.

The earlier strict TypeScript + Vite comparison baseline remains in git history at `982b2cef`.

With `node tool/serve.mjs` running in your clone, open `http://127.0.0.1:4173/example/counter/`
for the counter or `http://127.0.0.1:4173/example/` for the task app. In the counter, clicking the button changes just
the number. In the task app, switching accounts clears the old account’s drafts and stops its
updates; committed sample data survives a reload by default. Both show the same pattern: decide what changes and when it should stop.

## Production plugin contract

The task app is a full reference journey, not a skeleton that deletes difficult features. Each
adapter can be selected at one composition point, `createTemplateServices` in
[`example/src/app/StarterRoot.mjs`](../example/src/app/StarterRoot.mjs). No runtime or build
dependency is added by these interfaces.

| Concern        | Contract                                                                                                                                                                                                    | Reference implementation                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Authentication | `auth(coordinator) -> { choices, activate, signOut?, start? }`; choices contain `{id,label}`. Verify identity with the provider before calling the coordinator; revoke old identity and sessions on switch. | `createDemoAuth` (A/B) or `createGuestAuth` (no sign-in).                                        |
| Persistence    | `load(identity)` returns an account snapshot or null; `save(identity,snapshot)` commits tasks and idempotency receipts together.                                                                            | `createBrowserPersistence`, `createMemoryPersistence`; no tokens or credentials.                 |
| Transport      | `forSession(session)` (or local `forAccount(identity)`) supplies async `list()`, `read(id)`, `complete(id,{note,etag,operationId})`.                                                                        | Direct `MemoryTaskServer` and `createHttpTaskTransport`.                                         |
| Recovery       | `recovery({session,api,newOperationId,diagnostics})` returns a repository implementing the feature's session-scoped commands, snapshots, watch and close.                                                   | `SessionTaskRepository` with optimistic state, stale-response rejection and identical-key retry. |

The default entry in [`example/src/main.mjs`](../example/src/main.mjs) explicitly selects these
development adapters. With `node tool/serve.mjs`:

- `/example/`: local A/B identities, browser-persisted sample tasks and receipts. Reload preserves committed tasks.
- `/example/?persistence=memory`: disposable state for repeatable tests or denied browser storage.
- `/example/?auth=guest`: automatically enters one guest lifetime with no sign-in controls.
- `/example/?transport=http`: performs real requests against the included loopback API, whose
  synthetic data persists until that development server stops. Combine query options as needed.
  Browser persistence does not reach a remote transport; that server owns its database.

The browser storage plugin is deliberately demo-only. Data is scoped by account and tenant key,
not encrypted or access-controlled; script and developer tools on the same origin can read it.
It stores **sample task records and idempotency receipts only**. It is not a concurrent-write
database. Never store passwords, session tokens or sensitive customer data there. Malformed
records fail rather than being silently overwritten. Clear the named sample storage or use memory
mode to reset development data.
Persistence plugins own their loaded snapshots. The demonstration server publishes a replacement
snapshot with tasks and receipts together, and leaves the loaded record unchanged if save fails.

### Connect a real backend

Replace the auth factory with your provider-specific adapter (server-authorized identity,
session-cookie revocation and stale-response handling). Replace transport with
`createHttpTaskTransport({ baseUrl: '/api/tasks' })`. Production transport uses same-origin
credentials, rejects redirects, validates response shapes and aborts pending fetches when its
session closes. List/detail reads also take an optional AbortSignal: a newer request for the
same list or task aborts the old one. Repository generation checks still discard stale replies
from plugins that ignore the signal. Superseding reads never abort a completion or retry.
Every HTTP request (including the response body) has one 15-second deadline; tune
`timeoutMs` at composition when needed. A timeout is unavailable/uncertain, not proof the server
rejected a write. Retry the original idempotency key, version token and note. It sends **no
caller-selected identity header**.

| Request                                                                                                        | Response                                                                             |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `GET /api/tasks`                                                                                               | JSON array of task records                                                           |
| `GET /api/tasks/:id`                                                                                           | JSON task record                                                                     |
| `POST /api/tasks/:id/complete` with JSON `{note}`, `If-Match` version token and `Idempotency-Key` operation ID | JSON completed task record, with greater revision and changed nonempty version token |

A task has `id`, `title`, nonnegative integer `revision`, `versionToken`, boolean `completed`
and string `note`. Status 401/403 means authentication/authorization failure; 409/412 conflict;
400/404/422 validation; 408/429/5xx unavailable/uncertain. A same-operation retry must not commit
twice. Server authorization, transactional idempotency, CSRF protection, rate limits, database
migrations, credential refresh, retention and secure logging are deployment responsibilities.
Do not deploy the demonstration API as authentication or persistence. It accepts synthetic
identities only, on loopback, and is a development fixture for the actual wire contract.

Recovery preserves retry state within a live session. A reload reads committed state from the
selected persistence provider; unsent drafts and unresolved pending operations are not persisted
by the client. If a product requires durable offline commands or cross-device synchronization,
implement that in its recovery/persistence adapter and test it explicitly.

## Repository map

| Location        | Owns                                                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core` | Framework-free session lifecycle, revocable session handles, typed failures, safe diagnostics                                             |
| `packages/dom`  | Imperative DOM builders (`el`, `svg`, `createSlot`, `fragment`), `setChildren`, `keyedList`, `Scope`, `signals`                           |
| `packages/ui`   | Theme tokens, layout, accessible controls, loading/error surfaces, and in-place `.update()` handles                                       |
| `example`       | Runnable task template, replaceable plugins, and a DOM counter                                                                            |
| `tool`          | Static dev server, optional loopback task API, syntax checks, zero-dep boundary checks, Node & real-Chrome test suites, CDP browser smoke |

## How updates work

The [architecture guide](architecture.md#how-views-update-and-clean-up) shows how to update
one part of a view, keep a row as it moves, and stop updates when a view is removed.

## Controls

`packages/ui` ships the controls apps keep needing, each `createX(props) -> { element, update }`:
`createTextField`, `createComposer`, `createToggleGroup`, `createStatus`, `createSelectableList`,
`createLog` (with `followBottom`), `createGrid`, `createSplitLayout`, plus buttons, notices and
`createAsyncContent`. `isPrimaryModifier(event)` and `isComposingKey(event)` answer the two keyboard
questions every shortcut handler asks. A control only one app needs goes in `example/src/controls/`
with its own stylesheet, not in `packages/ui`.

## Consume from another app

An app that keeps its own copy of the DOM runtime takes updates with `tool/vendor_dom.mjs` instead
of editing the copy. From the app's root, with this starter checked out next to it:

```sh
node ../vanilla-web-starter/tool/vendor_dom.mjs --write --into src/vendor/dom --script scripts/vendor-dom.mjs
node scripts/vendor-dom.mjs --check --into src/vendor/dom   # in the app's CI; needs no starter checkout
```

`--write` copies the committed `packages/dom/src/*.mjs` and `types/dom/*.d.mts` at the starter's
HEAD, records the commit and each file's SHA-256 in `UPSTREAM.json`, and copies the script itself.
`--check` fails on any edited, missing or extra file, or an edited script copy. Include the repository's [MIT notice](../LICENSE) when distributing these copies.

Link `packages/ui/styles.css` in HTML and import the public `.mjs` entrypoints directly:

```html
<link rel="stylesheet" href="./packages/ui/styles.css" />
<div id="root"></div>
```

```js
import { SessionCoordinator } from './packages/core/src/index.mjs';
import { mount } from './packages/dom/src/index.mjs';
import { ActionButton, createNoticeHost, PageSurface, UiTheme } from './packages/ui/src/index.mjs';

const coordinator = new SessionCoordinator();
mount(document.getElementById('root'), (scope) => {
  const { element } = createNoticeHost(scope, {
    children: PageSurface({
      title: 'App',
      children: ActionButton({
        label: 'Sign in',
        pendingLabel: 'Switching',
        onPress: () => void coordinator.activate({ accountId: 'A' }),
      }),
    }),
  });
  return UiTheme({ seedColor: '#315b54', children: element });
});
```

## Influences

Greg Marshall's [`marshallworks/ultimate-web`](https://github.com/marshallworks/ultimate-web) (`ignore.js` / `rounded.js`) and [`marshallworks/7GUIs`](https://github.com/marshallworks/7GUIs) demonstrated that returning real `HTMLElement` nodes directly without a build step or virtual DOM covers standard GUI tasks cleanly. `vanilla-web-starter` builds on that zero-dependency, zero-build premise for multi-step stateful apps by adding explicit LIFO cleanup scopes, keyed in-place updates, accessible controls, and session/request isolation.

See [the architecture contract](architecture.md) for ownership and lifecycle rules.

## Related work

- [Lit](https://lit.dev/docs/components/rendering/) updates real DOM from reactive templates, with
  no virtual DOM. [A build step is optional](https://lit.dev/docs/tools/requirements/), and its
  [starter kits](https://lit.dev/docs/tools/starter-kits/) are useful points of comparison. This
  starter uses explicit bindings and mutation handles instead of a template renderer.
- [Blink.new's HTML/CSS/JS starter](https://blink.new/p/simple-html-js-css-web-app-starter-8e7hn54m)
  is a comparable scaffold for plain web technologies, not an influence on this runtime.
