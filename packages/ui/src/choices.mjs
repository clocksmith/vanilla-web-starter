import { el, keyedList, setAttr } from '../../dom/src/index.mjs';

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** A labelled group of buttons, exactly one of which is pressed. */
export function createToggleGroup                  (
  initial,
) {

  let props = initial;
  const root = el('div', { className: 'ui-toggle-group', role: 'group' });
  const buttons = keyedList       (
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
      const update = ({ option, pressed }) => {
        setText(button, option.label);
        setAttr(button, 'aria-pressed', pressed);
      };
      update(first);
      return { element: button, update };
    },
  );

  const update = (next) => {
    props = next;
    setAttr(root, 'aria-label', next.label);
    buttons.update(
      next.options.map((option) => ({ option, pressed: option.value === next.value })),
    );
  };

  update(initial);
  return { element: root, update };
}

/** A live readout such as a count. Assistive technology announces the new value when it changes. */
export function createStatus(initial) {
  // The caption is hidden from assistive technology because the readout already carries the name.
  const caption = el('span', { className: 'ui-status-label', attrs: { 'aria-hidden': true } });
  const status = el('span', { className: 'ui-status-value', role: 'status' });
  const root = el('p', { className: 'ui-status' }, caption, status);

  const update = ({ label, value, hideLabel = false }) => {
    setText(caption, label);
    caption.hidden = hideLabel;
    setAttr(status, 'aria-label', label);
    setText(status, String(value));
  };

  update(initial);
  return { element: root, status, update };
}

/**
 * A labelled list of choices, one of which may be current. Rows are keyed, so an update or a
 * reorder keeps each row's button, and focus stays on the item that had it.
 */
export function createSelectableList(initial) {

  let props = initial;
  const root = el('ul', { className: 'ui-list', role: 'list' });
  const rows = keyedList                                        (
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
      const setItem = ({ label, detail, marker, ariaLabel }) => {
        setText(labelEl, label);
        setText(detailEl, detail ?? '');
        setText(markerEl, marker ?? '');
        setAttr(button, 'aria-label', ariaLabel ?? (marker ? `${label} ${marker}` : label));
      };
      const update = ({ item, current }) => {
        setItem(item);
        setAttr(button, 'aria-current', current ? 'true' : undefined);
      };
      update(first);
      return { element: el('li', { className: 'ui-list-item' }, button), button, setItem, update };
    },
  );

  const update = (next) => {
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
