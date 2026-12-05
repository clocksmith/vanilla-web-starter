import { el, keyedList, setAttr, type KeyedRow } from '@vanilla-web-starter/dom';

function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export type ToggleOption<T extends string = string> = {
  readonly value: T;
  readonly label: string;
};

export type ToggleGroupProps<T extends string = string> = {
  readonly label: string;
  readonly options: readonly ToggleOption<T>[];
  /** The option whose button is pressed. */
  readonly value: T;
  /** Called when a button other than the pressed one is activated. */
  readonly onChange: (value: T) => void;
};

export type ToggleGroupHandle<T extends string = string> = {
  readonly element: HTMLDivElement;
  update(props: ToggleGroupProps<T>): void;
};

/** A labelled group of buttons, exactly one of which is pressed. */
export function createToggleGroup<T extends string>(
  initial: ToggleGroupProps<T>,
): ToggleGroupHandle<T> {
  type Entry = { readonly option: ToggleOption<T>; readonly pressed: boolean };
  let props = initial;
  const root = el('div', { className: 'ui-toggle-group', role: 'group' });
  const buttons = keyedList<Entry>(
    root,
    (entry) => entry.option.value,
    (first) => {
      const { value } = first.option;
      const button = el('button', {
        type: 'button',
        className: 'ui-toggle',
        on: {
          click: () => {
            if (value !== props.value) props.onChange(value);
          },
        },
      });
      const update = ({ option, pressed }: Entry) => {
        setText(button, option.label);
        setAttr(button, 'aria-pressed', pressed);
      };
      update(first);
      return { element: button, update };
    },
  );

  const update = (next: ToggleGroupProps<T>) => {
    props = next;
    setAttr(root, 'aria-label', next.label);
    buttons.update(
      next.options.map((option) => ({ option, pressed: option.value === next.value })),
    );
  };

  update(initial);
  return { element: root, update };
}

export type StatusProps = {
  /** The accessible name of the readout, and the visible caption beside it. */
  readonly label: string;
  readonly value: string | number;
  /** Shows the value alone. The name is unchanged. */
  readonly hideLabel?: boolean;
};

export type StatusHandle = {
  readonly element: HTMLParagraphElement;
  /** The `role="status"` node. Its text is exactly the value. */
  readonly status: HTMLSpanElement;
  update(props: StatusProps): void;
};

/** A live readout such as a count. Assistive technology announces the new value when it changes. */
export function createStatus(initial: StatusProps): StatusHandle {
  // The caption is hidden from assistive technology because the readout already carries the name.
  const caption = el('span', { className: 'ui-status-label', attrs: { 'aria-hidden': true } });
  const status = el('span', { className: 'ui-status-value', role: 'status' });
  const root = el('p', { className: 'ui-status' }, caption, status);

  const update = ({ label, value, hideLabel = false }: StatusProps) => {
    setText(caption, label);
    caption.hidden = hideLabel;
    setAttr(status, 'aria-label', label);
    setText(status, String(value));
  };

  update(initial);
  return { element: root, status, update };
}

export type SelectableItem = {
  readonly key: string;
  readonly label: string;
  /** A second, quieter line. Shown, but not part of the accessible name. */
  readonly detail?: string | undefined;
  /** A short state such as "unread". Shown as a badge and appended to the accessible name. */
  readonly marker?: string | undefined;
};

export type SelectableListProps = {
  readonly label: string;
  readonly items: readonly SelectableItem[];
  /** The item marked `aria-current="true"`, if any. */
  readonly currentKey?: string | undefined;
  readonly onSelect: (key: string) => void;
};

export type SelectableRow = {
  readonly element: HTMLLIElement;
  readonly button: HTMLButtonElement;
  /** Updates this row alone. Whether it is current does not change. */
  setItem(item: SelectableItem): void;
};

export type SelectableListHandle = {
  readonly element: HTMLUListElement;
  update(props: SelectableListProps): void;
  get(key: string): SelectableRow | undefined;
};

/**
 * A labelled list of choices, one of which may be current. Rows are keyed, so an update or a
 * reorder keeps each row's button, and focus stays on the item that had it.
 */
export function createSelectableList(initial: SelectableListProps): SelectableListHandle {
  type Entry = { readonly item: SelectableItem; readonly current: boolean };
  let props = initial;
  const root = el('ul', { className: 'ui-list', role: 'list' });
  const rows = keyedList<Entry, KeyedRow<Entry> & SelectableRow>(
    root,
    (entry) => entry.item.key,
    (first) => {
      const { key } = first.item;
      const labelEl = el('span', { className: 'ui-list-label' });
      const detailEl = el('span', { className: 'ui-list-detail' });
      const markerEl = el('span', { className: 'ui-list-marker' });
      const button = el(
        'button',
        {
          type: 'button',
          className: 'ui-list-button',
          on: {
            click: () => {
              props.onSelect(key);
            },
          },
        },
        el('span', { className: 'ui-list-text' }, labelEl, detailEl),
        markerEl,
      );
      const setItem = ({ label, detail, marker }: SelectableItem) => {
        setText(labelEl, label);
        setText(detailEl, detail ?? '');
        setText(markerEl, marker ?? '');
        setAttr(button, 'aria-label', marker ? `${label} ${marker}` : label);
      };
      const update = ({ item, current }: Entry) => {
        setItem(item);
        setAttr(button, 'aria-current', current ? 'true' : undefined);
      };
      update(first);
      return { element: el('li', { className: 'ui-list-item' }, button), button, setItem, update };
    },
  );

  const update = (next: SelectableListProps) => {
    props = next;
    setAttr(root, 'aria-label', next.label);
    const focused = root.ownerDocument.activeElement;
    rows.update(next.items.map((item) => ({ item, current: item.key === next.currentKey })));
    // A browser drops focus from a row that had to move; give it back to the same button.
    if (focused instanceof HTMLElement && root.contains(focused)) {
      if (root.ownerDocument.activeElement !== focused) focused.focus();
    }
  };

  update(initial);
  return { element: root, update, get: (key) => rows.get(key) };
}
