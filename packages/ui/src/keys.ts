type ModifierEvent = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'view' | 'target'>;

/**
 * True when the platform's main shortcut modifier is held: Cmd on Apple platforms, Ctrl elsewhere.
 * The platform is read from the event's own window, so this works in any document.
 */
export function isPrimaryModifier(event: ModifierEvent): boolean {
  const target = event.target;
  const view = event.view ?? (target instanceof Node ? target.ownerDocument?.defaultView : null);
  const apple = /mac|iphone|ipad/i.test(view?.navigator.platform ?? '');
  return apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

/**
 * True for a key press that belongs to an input method, including the Enter that confirms a
 * composition. Such a key must never submit, commit or navigate. Safari reports the confirming
 * Enter after `compositionend` with only `keyCode` 229 to tell it apart.
 */
export function isComposingKey(event: Pick<KeyboardEvent, 'isComposing' | 'keyCode'>): boolean {
  return event.isComposing || event.keyCode === 229;
}
