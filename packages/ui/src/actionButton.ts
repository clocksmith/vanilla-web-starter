import { el, setAttr } from '@vanilla-web-starter/dom';

export type ActionButtonProps = {
  readonly label: string;
  readonly pendingLabel: string;
  /** Omit to disable the button. */
  readonly onPress?: (() => void) | undefined;
  readonly pending?: boolean;
};

export type ActionButtonHandle = {
  readonly element: HTMLButtonElement;
  update(props: ActionButtonProps): void;
};

/** The primary action, updatable in place without losing focus. */
export function createActionButton(initial: ActionButtonProps): ActionButtonHandle {
  let currentPress = initial.onPress;
  const button = el('button', {
    type: 'button',
    className: 'ui-button ui-button-primary',
    on: {
      click: () => {
        currentPress?.();
      },
    },
  });

  const update = ({ label, pendingLabel, onPress, pending = false }: ActionButtonProps) => {
    currentPress = onPress;
    button.disabled = pending || !onPress;
    // Announces the change to "Saving" without moving focus.
    setAttr(button, 'aria-live', pending ? 'polite' : undefined);
    setAttr(button, 'aria-busy', pending || undefined);
    button.textContent = pending ? pendingLabel : label;
  };

  update(initial);
  return { element: button, update };
}

/** Convenience builder returning the button element directly. */
export function ActionButton(props: ActionButtonProps): HTMLButtonElement {
  return createActionButton(props).element;
}
