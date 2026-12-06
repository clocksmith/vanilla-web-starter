import { el, setAttr } from '../../dom/src/index.mjs';

/** The primary action, updatable in place without losing focus. */
export function createActionButton(initial) {
  let currentPress = initial.onPress;
  const button = el('button', {
    type: 'button',
    className: 'ui-button ui-button-primary',
    // Keep the live region present before the label flips to pendingLabel.
    attrs: { 'aria-live': 'polite' },
    on: {
      click: () => {
        currentPress?.();
      },
    },
  });

  const update = ({ label, pendingLabel, onPress, pending = false }) => {
    currentPress = onPress;
    button.disabled = pending || !onPress;
    setAttr(button, 'aria-busy', pending || undefined);
    button.textContent = pending ? pendingLabel : label;
  };

  update(initial);
  return { element: button, update };
}

/** Convenience builder returning the button element directly. */
export function ActionButton(props) {
  return createActionButton(props).element;
}
