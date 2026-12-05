import { el, fragment, type DomChild, type Scope } from '@vanilla-web-starter/dom';

export type Notify = (text: string) => void;

export type NoticeHostOptions = {
  readonly children?: DomChild;
  readonly durationMs?: number;
};

export type NoticeHostHandle = {
  readonly element: DocumentFragment;
  readonly notify: Notify;
};

/**
 * Hosts brief confirmations for everything inside it. The message region stays in the document, so
 * assistive technology announces each new notice without focus moving.
 */
export function createNoticeHost(scope: Scope, options: NoticeHostOptions = {}): NoticeHostHandle {
  const duration = options.durationMs ?? 4000;
  let cancelTimer: (() => void) | null = null;

  const region = el('div', {
    className: 'ui-notice',
    role: 'status',
    attrs: { 'aria-live': 'polite' },
    dataset: { visible: false },
  });

  const notify: Notify = (next) => {
    if (scope.disposed) return;
    cancelTimer?.();
    cancelTimer = null;
    region.replaceChildren(next === '' ? '' : el('span', null, next));
    region.dataset.visible = String(next !== '');
    if (next === '') return;
    cancelTimer = scope.timeout(() => {
      cancelTimer = null;
      region.replaceChildren();
      region.dataset.visible = 'false';
    }, duration);
  };

  return {
    element: fragment(options.children, region),
    notify,
  };
}
