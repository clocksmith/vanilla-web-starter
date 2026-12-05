import { el, nextId, setAttr, setInputValue } from '@vanilla-web-starter/dom';
import { createActionButton } from './actionButton.js';
import { isComposingKey, isPrimaryModifier } from './keys.js';

/** Applies the label, hint and error wiring shared by the text field and the composer. */
function describeField(
  control: HTMLElement,
  parts: {
    readonly labelEl: HTMLElement;
    readonly hintEl: HTMLElement;
    readonly errorEl: HTMLElement;
  },
  text: {
    readonly label: string;
    readonly hideLabel?: boolean | undefined;
    readonly hint?: string | undefined;
    readonly errorMessage?: string | undefined;
  },
): void {
  const { labelEl, hintEl, errorEl } = parts;
  if (labelEl.textContent !== text.label) labelEl.textContent = text.label;
  // Hidden with CSS only, so the label stays the control's accessible name.
  setAttr(labelEl, 'data-hidden', text.hideLabel ? 'true' : undefined);
  if (hintEl.textContent !== (text.hint ?? '')) hintEl.textContent = text.hint ?? '';
  if (errorEl.textContent !== (text.errorMessage ?? '')) {
    errorEl.textContent = text.errorMessage ?? '';
  }
  const described = [text.hint ? hintEl.id : '', text.errorMessage ? errorEl.id : ''];
  setAttr(control, 'aria-describedby', described.filter(Boolean).join(' ') || undefined);
  setAttr(control, 'aria-invalid', text.errorMessage ? 'true' : undefined);
}

function fieldParts(id: string) {
  return {
    labelEl: el('label', { className: 'ui-label', htmlFor: id }),
    hintEl: el('p', { id: `${id}-hint`, className: 'ui-hint' }),
    errorEl: el('p', {
      id: `${id}-error`,
      className: 'ui-error',
      role: 'status',
      attrs: { 'aria-live': 'polite' },
    }),
  };
}

export type TextFieldProps = {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly type?: 'text' | 'search';
  readonly placeholder?: string;
  readonly hint?: string | undefined;
  readonly errorMessage?: string | undefined;
  /** Hides the label visually. It is still the input's accessible name. */
  readonly hideLabel?: boolean;
  /** Escape empties a non-empty field and reports `''` through `onChange`. */
  readonly clearOnEscape?: boolean;
  readonly disabled?: boolean;
};

export type TextFieldHandle = {
  readonly element: HTMLDivElement;
  readonly input: HTMLInputElement;
  update(props: TextFieldProps): void;
};

/** A labelled single-line input. Updates in place, so typing keeps focus and caret. */
export function createTextField(initial: TextFieldProps): TextFieldHandle {
  const id = nextId('field');
  let props = initial;
  const parts = fieldParts(id);
  const input = el('input', {
    id,
    className: 'ui-input',
    autoComplete: 'off',
    on: {
      input: () => {
        props.onChange(input.value);
      },
      keydown: (event) => {
        if (event.key !== 'Escape' || !props.clearOnEscape || isComposingKey(event)) return;
        if (input.value === '') return;
        event.preventDefault();
        input.value = '';
        props.onChange('');
      },
    },
  });
  const root = el(
    'div',
    { className: 'ui-field' },
    parts.labelEl,
    input,
    parts.hintEl,
    parts.errorEl,
  );

  const update = (next: TextFieldProps) => {
    props = next;
    const type = next.type ?? 'text';
    if (input.type !== type) input.type = type;
    input.placeholder = next.placeholder ?? '';
    input.disabled = next.disabled ?? false;
    setInputValue(input, next.value);
    describeField(input, parts, next);
  };

  update(initial);
  return { element: root, input, update };
}

export type ComposerProps = {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Called by the button and by the primary modifier + Enter, only while submitting is allowed. */
  readonly onSubmit: () => void;
  readonly submitLabel: string;
  /** Button text while `pending`. Defaults to `submitLabel`. */
  readonly pendingLabel?: string;
  /** Default true. */
  readonly canSubmit?: boolean;
  /** A submit is in flight: the button is disabled and marked busy. The text stays editable. */
  readonly pending?: boolean;
  readonly placeholder?: string;
  readonly hint?: string | undefined;
  readonly errorMessage?: string | undefined;
  readonly hideLabel?: boolean;
  readonly rows?: number;
};

export type ComposerHandle = {
  readonly element: HTMLDivElement;
  readonly input: HTMLTextAreaElement;
  readonly submitButton: HTMLButtonElement;
  update(props: ComposerProps): void;
};

/**
 * A labelled textarea with a submit button. Cmd+Enter (Apple) or Ctrl+Enter (elsewhere) submits.
 * Nothing submits while an input method is composing, and an outside value update leaves the
 * text alone until the composition ends.
 */
export function createComposer(initial: ComposerProps): ComposerHandle {
  const id = nextId('composer');
  let props = initial;
  let composing = false;
  const allowed = () => (props.canSubmit ?? true) && !props.pending;
  const submit = () => {
    if (allowed()) props.onSubmit();
  };
  const parts = fieldParts(id);
  const input = el('textarea', {
    id,
    className: 'ui-textarea',
    on: {
      input: () => {
        props.onChange(input.value);
      },
      compositionstart: () => {
        composing = true;
      },
      compositionend: () => {
        composing = false;
      },
      keydown: (event) => {
        if (event.key !== 'Enter' || !isPrimaryModifier(event)) return;
        if (composing || isComposingKey(event)) return;
        event.preventDefault();
        submit();
      },
    },
  });
  const button = createActionButton({ label: '', pendingLabel: '' });
  const root = el(
    'div',
    { className: 'ui-field ui-composer' },
    parts.labelEl,
    input,
    parts.hintEl,
    parts.errorEl,
    button.element,
  );

  const update = (next: ComposerProps) => {
    props = next;
    input.placeholder = next.placeholder ?? '';
    input.rows = next.rows ?? 3;
    // Writing the value would cancel a composition; the input event that ends it reports the text.
    if (!composing) setInputValue(input, next.value);
    describeField(input, parts, next);
    button.update({
      label: next.submitLabel,
      pendingLabel: next.pendingLabel ?? next.submitLabel,
      onPress: (next.canSubmit ?? true) ? submit : undefined,
      pending: next.pending ?? false,
    });
  };

  update(initial);
  return { element: root, input, submitButton: button.element, update };
}
