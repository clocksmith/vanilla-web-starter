import { el, setChildren, type DomChild } from '@vanilla-web-starter/dom';

export type AsyncContentProps = {
  readonly loadingLabel: string;
  readonly emptyLabel: string;
  readonly retryLabel: string;
  /** Rendered whenever present, including during a refresh and beside a recoverable error. */
  readonly content?: DomChild;
  readonly loading?: boolean;
  readonly errorMessage?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
};

export type AsyncContentHandle = {
  readonly element: HTMLDivElement;
  update(props: AsyncContentProps): void;
};

/**
 * Retains same-session content during refresh and recoverable errors.
 * Keeps the status region mounted permanently so assistive technology announces the first error.
 */
export function createAsyncContent(initial: AsyncContentProps): AsyncContentHandle {
  let currentRetry = initial.onRetry;
  let currentContent: DomChild = undefined;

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
  }: AsyncContentProps) => {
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

    const children: Node[] = [];
    if (loading) children.push(progress);
    if (hasContent) children.push(contentSlot);
    else if (!loading && !errorMessage) children.push(emptyText);
    children.push(errorRegion);
    if (errorMessage && onRetry) children.push(retryButton);

    // Preserve DOM node identity for children that remain mounted (e.g. focused inputs in contentSlot).
    for (let i = 0; i < children.length; i += 1) {
      const target = children[i]!;
      const existing = root.childNodes[i] ?? null;
      if (existing !== target) root.insertBefore(target, existing);
    }
    while (root.childNodes.length > children.length) {
      root.lastChild!.remove();
    }
  };

  update(initial);
  return { element: root, update };
}

/** Convenience builder returning the root element directly. */
export function AsyncContent(props: AsyncContentProps): HTMLDivElement {
  return createAsyncContent(props).element;
}
