import {
  el,
  nextId,
  setAttr,
  setChildren,
  setInputValue,
  type DomChild,
} from '@vanilla-web-starter/dom';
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

export type SecondaryActionProps = {
  readonly label: string;
  readonly onPress?: (() => void) | undefined;
};

export type SecondaryActionHandle = {
  readonly element: HTMLButtonElement;
  update(props: SecondaryActionProps): void;
};

/** A low-emphasis action whose label and press handler update in place. Omit `onPress` to disable it. */
export function createSecondaryAction(initial: SecondaryActionProps): SecondaryActionHandle {
  let currentPress = initial.onPress;
  const button = el('button', {
    type: 'button',
    className: 'ui-button ui-button-text',
    on: {
      click: () => {
        currentPress?.();
      },
    },
  });
  const update = ({ label, onPress }: SecondaryActionProps) => {
    currentPress = onPress;
    button.textContent = label;
    button.disabled = !onPress;
  };
  update(initial);
  return { element: button, update };
}

/** A low-emphasis action. Omit `onPress` to disable it. */
export function SecondaryAction(props: SecondaryActionProps): HTMLButtonElement {
  return createSecondaryAction(props).element;
}

export type SectionHeadingProps = {
  readonly title: string;
  readonly eyebrow?: string;
  readonly description?: string;
};

export type SectionHeadingHandle = {
  readonly element: HTMLDivElement;
  update(props: SectionHeadingProps): void;
};

export function createSectionHeading(initial: SectionHeadingProps): SectionHeadingHandle {
  const eyebrowEl = el('p', { className: 'ui-eyebrow' });
  const titleEl = el('h2', { className: 'ui-heading-title' });
  const descriptionEl = el('p', { className: 'ui-heading-description' });
  const root = el('div', { className: 'ui-heading' });
  const update = ({ title, eyebrow, description }: SectionHeadingProps) => {
    eyebrowEl.textContent = eyebrow ?? '';
    titleEl.textContent = title;
    descriptionEl.textContent = description ?? '';
    setChildren(root, eyebrow ? eyebrowEl : null, titleEl, description ? descriptionEl : null);
  };
  update(initial);
  return { element: root, update };
}

export function SectionHeading(props: SectionHeadingProps): HTMLDivElement {
  return createSectionHeading(props).element;
}

export function ContentCard({ children }: { readonly children: DomChild }): HTMLDivElement {
  return el('div', { className: 'ui-card ui-card-padded' }, Section({ children }));
}

export function BodyCopy({
  children,
  tone = 'default',
  live = false,
}: {
  readonly children: string;
  readonly tone?: 'default' | 'error';
  readonly live?: boolean;
}): HTMLParagraphElement {
  return el(
    'p',
    {
      className: tone === 'error' ? 'ui-error' : 'ui-body',
      ...(live ? { role: tone === 'error' ? 'alert' : 'status' } : {}),
    },
    children,
  );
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

export type StatusBadgeProps = {
  readonly label: string;
  readonly highlighted?: boolean;
};

export type StatusBadgeHandle = {
  readonly element: HTMLSpanElement;
  update(props: StatusBadgeProps): void;
};

export function createStatusBadge(initial: StatusBadgeProps): StatusBadgeHandle {
  const badge = el('span', { className: 'ui-badge' });
  const update = ({ label, highlighted = false }: StatusBadgeProps) => {
    badge.textContent = label;
    badge.dataset.highlighted = String(highlighted);
  };
  update(initial);
  return { element: badge, update };
}

export function StatusBadge(props: StatusBadgeProps): HTMLSpanElement {
  return createStatusBadge(props).element;
}

export type NoteInputProps = {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label: string;
  readonly hint: string;
  readonly readOnly?: boolean;
  readonly errorMessage?: string | undefined;
};

export type NoteInputHandle = {
  readonly element: HTMLDivElement;
  update(props: NoteInputProps): void;
};

/** A labelled multi-line text field. Updates in place so typing never loses focus or selection. */
export function createNoteInput(initial: NoteInputProps): NoteInputHandle {
  const id = nextId('note');
  const errorId = `${id}-error`;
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
  const errorEl = el('p', {
    id: errorId,
    className: 'ui-error',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
  });
  const root = el('div', { className: 'ui-field' }, labelEl, textarea, errorEl);

  const update = ({
    value,
    onChange,
    label,
    hint,
    readOnly = false,
    errorMessage,
  }: NoteInputProps) => {
    currentChange = onChange;
    labelEl.textContent = label;
    textarea.placeholder = hint;
    textarea.readOnly = readOnly;
    setInputValue(textarea, value);
    errorEl.textContent = errorMessage ?? '';
    setAttr(textarea, 'aria-invalid', errorMessage ? 'true' : undefined);
    setAttr(textarea, 'aria-describedby', errorMessage ? errorId : undefined);
  };

  update(initial);
  return { element: root, update };
}
