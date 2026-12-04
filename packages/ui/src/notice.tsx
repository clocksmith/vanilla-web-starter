import { component, createContext, useContext, type Child } from '@vanilla-web-starter/dom';

export type Notify = (text: string) => void;

const NoticeContext = createContext<Notify | null>(null);

export type NoticeHostProps = {
  readonly children?: Child;
  readonly durationMs?: number;
};

/**
 * Hosts brief confirmations for everything inside it. The message region stays in the document, so
 * assistive technology announces each new notice without focus moving.
 */
export const NoticeHost = component<NoticeHostProps>((ctx) => {
  let text = '';
  let duration = 4000;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
  };

  const notify: Notify = (next) => {
    clearTimer();
    text = next;
    ctx.invalidate();
    timer = setTimeout(() => {
      text = '';
      timer = null;
      ctx.invalidate();
    }, duration);
  };

  ctx.provide(NoticeContext, notify);
  ctx.onCleanup(clearTimer);

  return ({ children, durationMs = 4000 }) => {
    duration = durationMs;
    return (
      <>
        {children}
        <div className="ui-notice" role="status" aria-live="polite" data-visible={text !== ''}>
          {text}
        </div>
      </>
    );
  };
});

/** Returns a function that shows a brief confirmation. Requires a NoticeHost above. */
export function useNotice(): Notify {
  const notify = useContext(NoticeContext);
  if (!notify) throw new Error('useNotice requires a NoticeHost above it');
  return notify;
}
