import { el, nextId, setChildren, type DomChild } from '@vanilla-web-starter/dom';
import { ContentArea } from './theme.js';

/** Ordinary page structure. Feature code supplies content, never layout values. */
export function PageSurface({
  title,
  children,
}: {
  readonly title: string;
  readonly children: DomChild;
}): HTMLDivElement {
  return el(
    'div',
    { className: 'ui-page' },
    el('header', { className: 'ui-page-bar' }, el('h1', { className: 'ui-page-title' }, title)),
    el('main', null, ContentArea({ children: Section({ children }) })),
  );
}

/** Vertical content rhythm shared by pages, forms and cards. */
export function Section({ children }: { readonly children: DomChild }): HTMLDivElement {
  return el('div', { className: 'ui-section' }, children);
}

/** A row of related actions that wraps on narrow screens. */
export function ActionGroup({ children }: { readonly children: DomChild }): HTMLDivElement {
  return el('div', { className: 'ui-action-group' }, children);
}

/** A low-emphasis action. Omit `onPress` to disable it. */
export function SecondaryAction({
  label,
  onPress,
}: {
  readonly label: string;
  readonly onPress?: (() => void) | undefined;
}): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      className: 'ui-button ui-button-text',
      disabled: !onPress,
      ...(onPress ? { on: { click: () => onPress() } } : {}),
    },
    label,
  );
}

export function SectionHeading({
  title,
  eyebrow,
  description,
}: {
  readonly title: string;
  readonly eyebrow?: string;
  readonly description?: string;
}): HTMLDivElement {
  return el(
    'div',
    { className: 'ui-heading' },
    eyebrow ? el('p', { className: 'ui-eyebrow' }, eyebrow) : null,
    el('h2', { className: 'ui-heading-title' }, title),
    description ? el('p', { className: 'ui-heading-description' }, description) : null,
  );
}

export function ContentCard({ children }: { readonly children: DomChild }): HTMLDivElement {
  return el('div', { className: 'ui-card ui-card-padded' }, Section({ children }));
}

export function BodyCopy({ children }: { readonly children: string }): HTMLParagraphElement {
  return el('p', { className: 'ui-body' }, children);
}

export type ActionTileProps = {
  readonly title: string;
  readonly status: DomChild;
  readonly onPress: () => void;
  readonly highlighted?: boolean;
};

export type ActionTileHandle = {
  readonly element: HTMLButtonElement;
  update(props: ActionTileProps): void;
};

/** A navigable resource, independent of models, repositories or accounts. */
export function createActionTile(initial: ActionTileProps): ActionTileHandle {
  let currentPress = initial.onPress;
  const mark = el('span', { className: 'ui-tile-mark', attrs: { 'aria-hidden': true } });
  const titleSpan = el('span', { className: 'ui-tile-title' });
  const statusSlot = el('span');
  const button = el(
    'button',
    {
      type: 'button',
      className: 'ui-card ui-tile',
      on: {
        click: () => {
          currentPress();
        },
      },
    },
    mark,
    // A space keeps the title and status as separate words in the button's accessible name.
    el('span', { className: 'ui-tile-text' }, titleSpan, ' ', statusSlot),
    el('span', { className: 'ui-tile-arrow', attrs: { 'aria-hidden': true } }, '→'),
  );

  const update = ({ title, status, onPress, highlighted = false }: ActionTileProps) => {
    currentPress = onPress;
    mark.dataset.highlighted = String(highlighted);
    titleSpan.textContent = title;
    setChildren(statusSlot, status);
  };

  update(initial);
  return { element: button, update };
}

export function ActionTile(props: ActionTileProps): HTMLButtonElement {
  return createActionTile(props).element;
}

export function StatusBadge({
  label,
  highlighted = false,
}: {
  readonly label: string;
  readonly highlighted?: boolean;
}): HTMLSpanElement {
  return el('span', { className: 'ui-badge', dataset: { highlighted } }, label);
}

export type NoteInputProps = {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly hint: string;
  readonly readOnly?: boolean;
};

export type NoteInputHandle = {
  readonly element: HTMLDivElement;
  update(props: NoteInputProps): void;
};

/** A labelled multi-line text field. Updates in place so typing never loses focus or selection. */
export function createNoteInput(initial: NoteInputProps): NoteInputHandle {
  const id = nextId('note');
  let currentChange = initial.onChange;
  const labelEl = el('label', { className: 'ui-label', htmlFor: id });
  const textarea = el('textarea', {
    id,
    className: 'ui-textarea',
    rows: 3,
    on: {
      input: () => {
        currentChange(textarea.value);
      },
    },
  });
  const root = el('div', { className: 'ui-field' }, labelEl, textarea);

  const update = ({ value, onChange, label, hint, readOnly = false }: NoteInputProps) => {
    currentChange = onChange;
    labelEl.textContent = label;
    textarea.placeholder = hint;
    textarea.readOnly = readOnly;
    if (textarea.value !== value) textarea.value = value;
  };

  update(initial);
  return { element: root, update };
}

export function NoteInput(props: NoteInputProps): HTMLDivElement {
  return createNoteInput(props).element;
}
