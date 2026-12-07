import { el } from '../../dom/src/index.mjs';
import { cleanup, render } from '../../dom/src/testing.mjs';
import { afterEach, describe, expect, it, screen, userEvent, vi } from '../../../tool/browser_test_lib.mjs';
import {
  ActionButton,
  BodyCopy,
  createActionButton,
  createAsyncContent,
  createNoteInput,
  createNoticeHost,
  PageSurface,
  SecondaryAction,
  UiTheme,
} from '../src/index.mjs';

afterEach(cleanup);

describe('@vanilla-web-starter/ui (pure imperative)', () => {
  it('disables ActionButton when onPress is absent and announces pending state', async () => {
    const onPress = vi.fn();
    let handle;
    render(() => {
      handle = createActionButton({ label: 'Save', pendingLabel: 'Saving', onPress });
      return handle.element;
    });
    const btn = screen.getByRole('button', { name: 'Save' })                     ;
    expect(btn.disabled).toBe(false);
    await userEvent.click(btn);
    expect(onPress).toHaveBeenCalledTimes(1);

    handle.update({ label: 'Save', pendingLabel: 'Saving', onPress, pending: true });
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe('Saving');
    expect(btn.getAttribute('aria-busy')).toBe('true');

    handle.update({ label: 'Save', pendingLabel: 'Saving' });
    expect(btn.disabled).toBe(true);
  });

  it('retains content beside errors and preserves the live status region in AsyncContent', async () => {
    const onRetry = vi.fn();
    let view;
    render(() => {
      view = createAsyncContent({
        loadingLabel: 'Loading',
        emptyLabel: 'Empty',
        retryLabel: 'Retry',
        loading: true,
      });
      return view.element;
    });
    expect(screen.getByRole('progressbar', { name: 'Loading' })).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();

    const content = el('p', null, 'Retained content');
    view.update({
      loadingLabel: 'Loading',
      emptyLabel: 'Empty',
      retryLabel: 'Retry',
      content,
      errorMessage: 'Network failed',
      onRetry,
    });
    expect(screen.getByText('Retained content')).toBeTruthy();
    expect(screen.getByText('Network failed')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows notices and clears timers on scope dispose', async () => {
    vi.useFakeTimers();
    try {
      let notify;
      const { unmount } = render((scope) => {
        const host = createNoticeHost(scope, {
          durationMs: 1000,
          children: ActionButton({ label: 'Ok', pendingLabel: '...', onPress: () => {} }),
        });
        notify = host.notify;
        return UiTheme({ seedColor: '#315b54', children: host.element });
      });
      notify('Saved');
      expect(screen.getByRole('status').textContent).toBe('Saved');
      vi.advanceTimersByTime(1000);
      expect(screen.getByRole('status').textContent).toBe('');
      notify('Again');
      unmount();
      vi.advanceTimersByTime(2000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves textarea focus across in-place NoteInput updates', async () => {
    const values           = [];
    let field;
    render(() => {
      field = createNoteInput({
        value: '',
        onChange: (next) => {
          values.push(next);
          field.update({ value: next, onChange: () => {}, label: 'Note', hint: 'Type...' });
        },
        label: 'Note',
        hint: 'Type...',
      });
      return field.element;
    });
    const box = screen.getByRole('textbox', { name: 'Note' });
    await userEvent.type(box, 'hi');
    expect(document.activeElement).toBe(box);
    expect(values).toContain('h');

    // Programmatic update preserves focused caret inside NoteInput via setInputValue.
    box.focus();
    (box).setSelectionRange(1, 1);
    field.update({
      value: 'hello world',
      onChange: () => {},
      label: 'Note',
      hint: 'Type...',
      errorMessage: 'Required field',
    });
    expect((box).selectionStart).toBe(1);
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Required field')).toBeTruthy();
  });

  it('preserves focus inside AsyncContent when loading finishes', () => {
    let view;
    const btn = el('button', { type: 'button' }, 'Keep focus');
    render(() => {
      view = createAsyncContent({
        loadingLabel: 'Loading',
        emptyLabel: 'Empty',
        retryLabel: 'Retry',
        loading: true,
        content: btn,
      });
      return view.element;
    });
    btn.focus();
    expect(document.activeElement).toBe(btn);
    view.update({
      loadingLabel: 'Loading',
      emptyLabel: 'Empty',
      retryLabel: 'Retry',
      loading: false,
      content: btn,
    });
    expect(document.activeElement).toBe(btn);
  });

  it('moves focus to the new PageSurface title when a replaced page drops the focused control', async () => {
    const original = Object.getOwnPropertyDescriptor(window.navigator, 'userActivation');
    const setActive = (hasBeenActive) =>
      Object.defineProperty(window.navigator, 'userActivation', {
        value: { hasBeenActive },
        configurable: true,
      });
    try {
      setActive(true);
      const { container } = render(() =>
        PageSurface({
          title: 'Tasks',
          children: SecondaryAction({ label: 'Open', onPress: () => {} }),
        }),
      );
      screen.getByRole('button', { name: 'Open' }).focus();
      container.replaceChildren(
        PageSurface({
          title: 'Task details',
          children: BodyCopy({ children: 'One task' }),
        }),
      );
      await Promise.resolve();
      const heading = screen.getByRole('heading', { level: 1, name: 'Task details' });
      expect(document.activeElement).toBe(heading);
      expect(heading.tabIndex).toBe(-1);

      // Leaves focus alone before user activation.
      setActive(false);
      document.body.focus();
      container.replaceChildren(
        PageSurface({
          title: 'Fresh load',
          children: BodyCopy({ children: 'Initial' }),
        }),
      );
      await Promise.resolve();
      expect(document.activeElement).not.toBe(
        screen.getByRole('heading', { level: 1, name: 'Fresh load' }),
      );

      // Leaves focus alone when an element outside the replaced page keeps focus.
      setActive(true);
      const outside = document.body.appendChild(el('button', { type: 'button' }, 'Outside'));
      outside.focus();
      container.replaceChildren(
        PageSurface({
          title: 'Background update',
          children: BodyCopy({ children: 'Quiet' }),
        }),
      );
      await Promise.resolve();
      expect(document.activeElement).toBe(outside);
      outside.remove();
    } finally {
      if (original) Object.defineProperty(window.navigator, 'userActivation', original);
      else delete window.navigator.userActivation;
    }
  });
});
