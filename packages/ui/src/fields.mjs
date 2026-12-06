import { el, nextId, setAttr, setInputValue } from '../../dom/src/index.mjs';
import { createActionButton } from './actionButton.mjs';
import { isComposingKey, isPrimaryModifier } from './keys.mjs';

/** Applies the label, hint and error wiring shared by the text field and the composer. */
function describeField(
  control,
  parts

   ,
  text

   ,
) {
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

function fieldParts(id) {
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

/** A labelled single-line input. Updates in place, so typing keeps focus and caret. */
export function createTextField(initial) {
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

  const update = (next) => {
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

/**
 * A labelled textarea with a submit button. Cmd+Enter (Apple) or Ctrl+Enter (elsewhere) submits.
 * Nothing submits while an input method is composing, and an outside value update leaves the
 * text alone until the composition ends.
 */
export function createComposer(initial) {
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

  const update = (next) => {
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
