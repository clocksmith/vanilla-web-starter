import { el, keyedList, setAttr } from '../../dom/src/index.mjs';

const BOTTOM_SLACK_PX = 4;

function isAtBottom(scroller) {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= BOTTOM_SLACK_PX;
}

/**
 * Runs `mutate` (which adds or changes content inside `scroller`) without moving the reader:
 * someone at the bottom stays at the bottom, someone who scrolled up stays where they are.
 */
export function followBottom(scroller, mutate) {
  const follow = isAtBottom(scroller);
  const top = scroller.scrollTop;
  mutate();
  const target = follow ? scroller.scrollHeight : top;
  if (scroller.scrollTop !== target) scroller.scrollTop = target;
}

/**
 * A labelled, keyboard-scrollable list of keyed text entries, such as a conversation. Updates go
 * through `followBottom`. Passing a different set of entries removes the old ones; call
 * `scrollToBottom` after switching to another conversation.
 */
export function createLog(initial) {
  const root = el('div', { className: 'ui-log', tabIndex: 0 });
  const rows = keyedList                    (
    root,
    (entry) => entry.key,
    (first) => {
      // One text node that only grows while text streams in, so a reader's selection survives.
      const text = root.ownerDocument.createTextNode('');
      const article = el('article', { className: 'ui-log-entry' }, text);
      let dataKeys           = [];
      const update = (entry) => {
        if (entry.text.startsWith(text.data)) text.appendData(entry.text.slice(text.length));
        else text.data = entry.text;
        setAttr(article, 'aria-label', entry.label);
        setAttr(article, 'aria-busy', entry.busy ? 'true' : undefined);
        const data = entry.data ?? {};
        for (const name of dataKeys) if (data[name] === undefined) delete article.dataset[name];
        dataKeys = Object.keys(data);
        for (const name of dataKeys) {
          const value = data[name];
          if (value !== undefined && article.dataset[name] !== value) article.dataset[name] = value;
        }
      };
      update(first);
      return { element: article, text, update };
    },
  );

  const update = ({ label, entries, role = 'region' }) => {
    setAttr(root, 'role', role);
    setAttr(root, 'aria-label', label);
    followBottom(root, () => {
      rows.update(entries);
    });
  };

  update(initial);
  return {
    element: root,
    update,
    appendText(key, text) {
      const row = rows.get(key);
      if (row && text !== '') {
        followBottom(root, () => {
          row.text.appendData(text);
        });
      }
      return row !== undefined;
    },
    get: (key) => rows.get(key)?.element,
    isAtBottom: () => isAtBottom(root),
    scrollToBottom() {
      root.scrollTop = root.scrollHeight;
    },
  };
}
