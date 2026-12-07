import {
  el,
  nextId,
  setAttr,
  setChildren,
  setInputValue,
} from '../../dom/src/index.mjs';
import { ContentArea } from './theme.mjs';

/**
 * Ordinary page structure. Feature code supplies content, never layout values.
 *
 * When a page replaces another, the control that was pressed is gone and the browser drops focus
 * to the document. The new page's title then takes focus, so a keyboard user continues from the
 * top of the page and a screen reader announces where they are. Focus that is still on a
 * surviving element is left alone, and so is a first load, before the person has used the page.
 */
export function PageSurface({ title, children }) {
  const heading = el('h1', { className: 'ui-page-title', tabIndex: -1 }, title);
  queueMicrotask(() => {
    if (!heading.isConnected) return;
    const page = heading.ownerDocument;
    const used = page.defaultView?.navigator.userActivation?.hasBeenActive ?? false;
    const lost = page.activeElement === null || page.activeElement === page.body;
    if (used && lost) heading.focus();
  });
  return el(
    'div',
    { className: 'ui-page' },
    el('header', { className: 'ui-page-bar' }, heading),
    el('main', null, ContentArea({ children: Section({ children }) })),
  );
}

/** Vertical content rhythm shared by pages, forms and cards. */
export function Section({ children }) {
  return el('div', { className: 'ui-section' }, children);
}

/** A row of related actions that wraps on narrow screens. */
export function ActionGroup({ children }) {
  return el('div', { className: 'ui-action-group' }, children);
}

/** A low-emphasis action whose label and press handler update in place. Omit `onPress` to disable it. */
export function createSecondaryAction(initial) {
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
  const update = ({ label, onPress }) => {
    currentPress = onPress;
    button.textContent = label;
    button.disabled = !onPress;
  };
  update(initial);
  return { element: button, update };
}

/** A low-emphasis action. Omit `onPress` to disable it. */
export function SecondaryAction(props) {
  return createSecondaryAction(props).element;
}

export function createSectionHeading(initial) {
  const eyebrowEl = el('p', { className: 'ui-eyebrow' });
  const titleEl = el('h2', { className: 'ui-heading-title' });
  const descriptionEl = el('p', { className: 'ui-heading-description' });
  const root = el('div', { className: 'ui-heading' });
  const update = ({ title, eyebrow, description }) => {
    eyebrowEl.textContent = eyebrow ?? '';
    titleEl.textContent = title;
    descriptionEl.textContent = description ?? '';
    setChildren(root, eyebrow ? eyebrowEl : null, titleEl, description ? descriptionEl : null);
  };
  update(initial);
  return { element: root, update };
}

export function SectionHeading(props) {
  return createSectionHeading(props).element;
}

export function ContentCard({ children }) {
  return el('div', { className: 'ui-card ui-card-padded' }, Section({ children }));
}

export function BodyCopy({
  children,
  tone = 'default',
  live = false,
}

 ) {
  return el(
    'p',
    {
      className: tone === 'error' ? 'ui-error' : 'ui-body',
      ...(live ? { role: tone === 'error' ? 'alert' : 'status' } : {}),
    },
    children,
  );
}

/** A navigable resource, independent of models, repositories or accounts. */
export function createActionTile(initial) {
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

  const update = ({ title, status, onPress, highlighted = false }) => {
    currentPress = onPress;
    mark.dataset.highlighted = String(highlighted);
    titleSpan.textContent = title;
    setChildren(statusSlot, status);
  };

  update(initial);
  return { element: button, update };
}

export function createStatusBadge(initial) {
  const badge = el('span', { className: 'ui-badge' });
  const update = ({ label, highlighted = false }) => {
    badge.textContent = label;
    badge.dataset.highlighted = String(highlighted);
  };
  update(initial);
  return { element: badge, update };
}

export function StatusBadge(props) {
  return createStatusBadge(props).element;
}

/** A labelled multi-line text field. Updates in place so typing never loses focus or selection. */
export function createNoteInput(initial) {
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
  }) => {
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
