/**
 * Pure imperative DOM construction helpers. No virtual DOM, no JSX, no reconciler.
 * Every helper creates or updates real browser DOM nodes directly.
 */

export type DomChild = Node | string | number | boolean | null | undefined | readonly DomChild[];

export type EventMap = HTMLElementEventMap;

export type ElementProps<K extends keyof HTMLElementTagNameMap> = {
  readonly className?: string;
  readonly id?: string;
  readonly type?: string;
  readonly role?: string;
  readonly htmlFor?: string;
  readonly placeholder?: string;
  readonly value?: string;
  readonly rows?: number;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly hidden?: boolean;
  readonly title?: string;
  readonly tabIndex?: number;
  readonly dataset?: Readonly<Record<string, string | boolean | undefined>>;
  readonly attrs?: Readonly<Record<string, string | boolean | number | null | undefined>>;
  readonly style?: Readonly<Record<string, string | undefined>>;
  readonly on?: {
    readonly [E in keyof EventMap]?: (event: EventMap[E]) => void;
  };
  readonly ref?: (element: HTMLElementTagNameMap[K]) => void;
};

let idCounter = 0;

/** Returns a document-unique id for pairing labels and controls. */
export function nextId(prefix = 'vws'): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

/** Appends flattened DOM children (skipping null, undefined, and booleans) to `parent`. */
export function appendChildren(parent: Node, ...children: readonly DomChild[]): void {
  for (const child of children) {
    if (child === null || child === undefined || typeof child === 'boolean') continue;
    if (Array.isArray(child)) {
      appendChildren(parent, ...child);
      continue;
    }
    if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/** Replaces all children of `parent` with the supplied DOM children. */
export function setChildren(
  parent: Element | DocumentFragment,
  ...children: readonly DomChild[]
): void {
  parent.replaceChildren();
  appendChildren(parent, ...children);
}

/** Creates a DocumentFragment containing the supplied children. */
export function fragment(...children: readonly DomChild[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  appendChildren(frag, ...children);
  return frag;
}

/** Creates a transparent container (`display: contents`) for dynamic route or gate switching. */
export function createSlot(): HTMLDivElement {
  return el('div', { style: { display: 'contents' } });
}

/** Sets or removes a DOM attribute based on a typed value. */
export function setAttr(
  element: Element,
  name: string,
  value: string | boolean | number | null | undefined,
): void {
  if (value === undefined || value === null || value === false) {
    element.removeAttribute(name);
    return;
  }
  element.setAttribute(name, value === true ? 'true' : String(value));
}

/** Applies CSS properties (including custom properties like `--ui-seed`) to an element. */
export function setStyle(
  element: HTMLElement,
  style: Readonly<Record<string, string | undefined>>,
): void {
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined) {
      if (key.startsWith('--')) element.style.removeProperty(key);
      else (element.style as unknown as Record<string, string>)[key] = '';
    } else if (key.startsWith('--')) {
      element.style.setProperty(key, value);
    } else {
      (element.style as unknown as Record<string, string>)[key] = value;
    }
  }
}

/**
 * Creates a real HTML element, applies its properties and event listeners, and appends children.
 * Returns the concrete DOM element directly.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: ElementProps<K> | null,
  ...children: readonly DomChild[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props) {
    if (props.className !== undefined) node.className = props.className;
    if (props.id !== undefined) node.id = props.id;
    if (props.role !== undefined) node.setAttribute('role', props.role);
    if (props.title !== undefined) node.title = props.title;
    if (props.tabIndex !== undefined) node.tabIndex = props.tabIndex;
    if (props.hidden !== undefined) node.hidden = props.hidden;
    if (props.type !== undefined && 'type' in node) {
      (node as HTMLButtonElement | HTMLInputElement).type = props.type;
    }
    if (props.htmlFor !== undefined && node instanceof HTMLLabelElement) {
      node.htmlFor = props.htmlFor;
    }
    if (props.placeholder !== undefined && 'placeholder' in node) {
      (node as HTMLInputElement | HTMLTextAreaElement).placeholder = props.placeholder;
    }
    if (props.rows !== undefined && node instanceof HTMLTextAreaElement) {
      node.rows = props.rows;
    }
    if (props.disabled !== undefined && 'disabled' in node) {
      (node as HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement).disabled =
        props.disabled;
    }
    if (props.readOnly !== undefined && 'readOnly' in node) {
      (node as HTMLInputElement | HTMLTextAreaElement).readOnly = props.readOnly;
    }
    if (props.value !== undefined && 'value' in node) {
      (node as HTMLInputElement | HTMLTextAreaElement).value = props.value;
    }
    if (props.dataset) {
      for (const [key, value] of Object.entries(props.dataset)) {
        if (value === undefined) delete node.dataset[key];
        else node.dataset[key] = String(value);
      }
    }
    if (props.attrs) {
      for (const [key, value] of Object.entries(props.attrs)) {
        setAttr(node, key, value);
      }
    }
    if (props.style) {
      setStyle(node, props.style);
    }
    if (props.on) {
      for (const [eventName, handler] of Object.entries(props.on)) {
        if (typeof handler === 'function') {
          node.addEventListener(eventName, handler as EventListener);
        }
      }
    }
    if (props.ref) props.ref(node);
  }
  appendChildren(node, ...children);
  return node;
}

export type KeyedRow<T> = {
  readonly element: Element;
  update(item: T): void;
  dispose?(): void;
};

export type KeyedListHandle<T> = {
  update(items: readonly T[]): void;
  dispose(): void;
};

/**
 * Reconciles a keyed list directly inside `container` without a virtual DOM.
 * Existing rows are updated in place and moved only when order changes; removed rows are disposed.
 */
export function keyedList<T>(
  container: Element,
  keyOf: (item: T) => string,
  createRow: (item: T) => KeyedRow<T>,
): KeyedListHandle<T> {
  const rows = new Map<string, KeyedRow<T>>();
  return {
    update(items) {
      const nextKeys = new Set<string>();
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]!;
        const key = keyOf(item);
        nextKeys.add(key);
        let row = rows.get(key);
        if (!row) {
          row = createRow(item);
          rows.set(key, row);
        } else {
          row.update(item);
        }
        const currentAtPos = container.children[i] ?? null;
        if (currentAtPos !== row.element) {
          container.insertBefore(row.element, currentAtPos);
        }
      }
      for (const [key, row] of [...rows.entries()]) {
        if (!nextKeys.has(key)) {
          row.element.remove();
          row.dispose?.();
          rows.delete(key);
        }
      }
    },
    dispose() {
      for (const row of rows.values()) {
        row.element.remove();
        row.dispose?.();
      }
      rows.clear();
    },
  };
}
