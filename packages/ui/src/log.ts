import { el, keyedList, setAttr, type KeyedRow } from '@vanilla-web-starter/dom';

const BOTTOM_SLACK_PX = 4;

function isAtBottom(scroller: Element): boolean {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= BOTTOM_SLACK_PX;
}

/**
 * Runs `mutate` (which adds or changes content inside `scroller`) without moving the reader:
 * someone at the bottom stays at the bottom, someone who scrolled up stays where they are.
 */
export function followBottom(scroller: Element, mutate: () => void): void {
  const follow = isAtBottom(scroller);
  const top = scroller.scrollTop;
  mutate();
  const target = follow ? scroller.scrollHeight : top;
  if (scroller.scrollTop !== target) scroller.scrollTop = target;
}

export type LogEntry = {
  readonly key: string;
  readonly text: string;
  /** Accessible name of the entry, such as the author. */
  readonly label?: string | undefined;
  /** Still being produced: sets `aria-busy="true"`. */
  readonly busy?: boolean;
  /** Written as `data-*` attributes for styling, such as `{ kind: 'outgoing' }`. */
  readonly data?: Readonly<Record<string, string | undefined>>;
};

export type LogProps = {
  readonly label: string;
  readonly entries: readonly LogEntry[];
  /** Default `region`. `log` makes assistive technology announce every addition. */
  readonly role?: string;
};

export type LogHandle = {
  readonly element: HTMLDivElement;
  update(props: LogProps): void;
  /** Grows one entry's text in place. Returns false when there is no such entry. */
  appendText(key: string, text: string): boolean;
  /** The live element of one entry. */
  get(key: string): HTMLElement | undefined;
  isAtBottom(): boolean;
  scrollToBottom(): void;
};

type EntryRow = KeyedRow<LogEntry> & { readonly element: HTMLElement; readonly text: Text };

/**
 * A labelled, keyboard-scrollable list of keyed text entries, such as a conversation. Updates go
 * through `followBottom`. Passing a different set of entries removes the old ones; call
 * `scrollToBottom` after switching to another conversation.
 */
export function createLog(initial: LogProps): LogHandle {
  const root = el('div', { className: 'ui-log', tabIndex: 0 });
  const rows = keyedList<LogEntry, EntryRow>(
    root,
    (entry) => entry.key,
    (first) => {
      // One text node that only grows while text streams in, so a reader's selection survives.
      const text = root.ownerDocument.createTextNode('');
      const article = el('article', { className: 'ui-log-entry' }, text);
      let dataKeys: string[] = [];
      const update = (entry: LogEntry) => {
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

  const update = ({ label, entries, role = 'region' }: LogProps) => {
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
