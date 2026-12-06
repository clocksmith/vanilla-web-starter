import { el, setChildren } from '../../dom/src/index.mjs';

/**
 * Retains same-session content during refresh and recoverable errors.
 * Keeps the status region mounted permanently so assistive technology announces the first error.
 */
export function createAsyncContent(initial) {
  let currentRetry = initial.onRetry;
  let currentContent           = undefined;

  const progress = el('progress', { className: 'ui-progress' });
  const contentSlot = el('div');
  const emptyText = el('p', { className: 'ui-body' });
  const errorText = el('p', { className: 'ui-error' });
  const errorRegion = el('div', {
    className: 'ui-async-error',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
  });
  const retryButton = el('button', {
    type: 'button',
    className: 'ui-button ui-button-text ui-align-start',
    on: {
      click: () => {
        currentRetry?.();
      },
    },
  });
  const root = el('div', { className: 'ui-async' });

  const update = ({
    loadingLabel,
    emptyLabel,
    retryLabel,
    content,
    loading = false,
    errorMessage,
    onRetry,
  }) => {
    currentRetry = onRetry;
    const hasContent = content !== undefined && content !== null && content !== false;

    progress.setAttribute('aria-label', loadingLabel);
    emptyText.textContent = emptyLabel;
    retryButton.textContent = retryLabel;

    if (hasContent && content !== currentContent) {
      setChildren(contentSlot, content);
      currentContent = content;
    } else if (!hasContent) {
      contentSlot.replaceChildren();
      currentContent = undefined;
    }

    if (errorMessage) {
      errorText.textContent = errorMessage;
      if (errorText.parentNode !== errorRegion) errorRegion.replaceChildren(errorText);
    } else {
      errorRegion.replaceChildren();
    }

    const children         = [];
    if (loading) children.push(progress);
    if (hasContent) children.push(contentSlot);
    else if (!loading && !errorMessage) children.push(emptyText);
    children.push(errorRegion);
    if (errorMessage && onRetry) children.push(retryButton);

    // Preserve DOM node identity for children that remain mounted (e.g. focused inputs in contentSlot).
    setChildren(root, ...children);
  };

  update(initial);
  return { element: root, update };
}

/** Convenience builder returning the root element directly. */
export function AsyncContent(props) {
  return createAsyncContent(props).element;
}
