# UI controls

Each control is `createX(props)` and returns `{ element, update(props), ... }`. It builds its DOM
once and updates it in place where possible. This helps preserve focus, caret, selection, IME
composition and scroll position; removing or moving an active node can still disturb its state. The declarations in [`types/ui`](../../types/ui) list every prop.

| Control                                       | What it renders                                                                                                                                                                                                                                           | Use it for                                   | Source                                                                   |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| `createTextField`                             | Labelled `input`, `type: 'text' \| 'search'`; `clearOnEscape`; `hideLabel` keeps the accessible name                                                                                                                                                      | Search boxes, single-line fields             | [fields.mjs](src/fields.mjs)                                             |
| `createComposer`                              | Labelled `textarea` plus a submit `button` with a real `disabled`; submits on Cmd+Enter (macOS) or Ctrl+Enter; never during IME composition                                                                                                               | Reply boxes, note entry                      | [fields.mjs](src/fields.mjs)                                             |
| `createToggleGroup`                           | `role="group"` named by `label`, one `button` per option, exactly one `aria-pressed="true"`                                                                                                                                                               | Filters, view switches                       | [choices.mjs](src/choices.mjs)                                           |
| `createStatus`                                | `role="status"` named by `label`; its text is the value alone                                                                                                                                                                                             | Counts, totals, save state                   | [choices.mjs](src/choices.mjs)                                           |
| `createSelectableList`                        | `role="list"` of `listitem`s, each one `button` named `label` + optional `marker`; the current one has `aria-current="true"`; `get(key).setItem(item)` updates one row                                                                                    | Thread lists, navigation lists               | [choices.mjs](src/choices.mjs)                                           |
| `createLog`                                   | Scrolling `role="region"` (configurable) of `article` entries named by `entry.label`, `aria-busy` while `entry.busy`, `data-*` from `entry.data`; `appendText(key, text)` grows one entry                                                                 | Conversations, activity feeds, streamed text | [log.mjs](src/log.mjs)                                                   |
| `createGrid`                                  | `role="grid"` table with `columnheader`s, `row`s (`aria-rowindex`), `gridcell`s (`aria-colindex`), one `aria-selected` active cell, `aria-readonly` columns, in-cell `textbox` editor with `aria-invalid` on a refused commit; `setCell` updates one cell | Editable tables and sheets                   | [grid.mjs](src/grid.mjs)                                                 |
| `createSplitLayout`                           | Full-height page: optional header, side pane, main pane, footer; no horizontal overflow at 390 px                                                                                                                                                         | Page frame                                   | [splitLayout.mjs](src/splitLayout.mjs)                                   |
| `createActionButton`, `createSecondaryAction` | `button` with pending state                                                                                                                                                                                                                               | Actions                                      | [actionButton.mjs](src/actionButton.mjs), [surfaces.mjs](src/surfaces.mjs) |
| `createAsyncContent`                          | Loading, empty, error-with-retry around content that stays mounted                                                                                                                                                                                        | Anything loaded                              | [asyncContent.mjs](src/asyncContent.mjs)                                 |
| `createNoticeHost`                            | Polite live region for transient notices                                                                                                                                                                                                                  | App-wide messages                            | [notice.mjs](src/notice.mjs)                                             |

Helpers: `followBottom(scroller, mutate)` changes content without moving a reader (bottom stays
bottom, scrolled-up stays put); `isPrimaryModifier(event)` is Cmd on Apple platforms and Ctrl
elsewhere; `isComposingKey(event)` is true for keys that belong to an IME composition.

## A screen that uses them

```js
// features/inbox/presentation/InboxScreen.mjs: reads a store, composes controls, creates no elements.
export function createInboxScreen(scope, store) {
  const unread = createStatus({ label: 'Unread threads', value: 0 });
  const threads = createSelectableList({ label: 'Threads', items: [], onSelect: store.open });
  const log = createLog({ label: 'Conversation', entries: [] });

  // One binding per thing shown. Each runs now and again only when its slice changes.
  scope.bind(
    store,
    (s) => s.unreadCount,
    (value) => unread.update({ label: 'Unread threads', value }),
  );
  scope.bind(
    store,
    (s) => ({ items: s.visibleThreads, currentKey: s.openId }),
    ({ items, currentKey }) =>
      threads.update({ label: 'Threads', items, currentKey, onSelect: store.open }),
    shallowEqual,
  );
  scope.bind(
    store,
    (s) => s.openMessages,
    (entries) => log.update({ label: 'Conversation', entries }),
  );

  // Streamed text is an event, not a new list: grow the one entry.
  scope.subscribe(store.tokens.subscribe, ({ messageId, text }) => log.appendText(messageId, text));

  return SplitLayout({ side: [unread.element, threads.element], main: log.element });
}
```

If a control's roles do not match what the app must render, write the app's own control in
`example/src/controls/` and reuse the helpers above. Do not bend the app to fit a control.
