// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { el } from '@vanilla-web-starter/dom';
import { cleanup, render } from '@vanilla-web-starter/dom/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActionButton,
  createActionButton,
  createAsyncContent,
  createNoteInput,
  createNoticeHost,
  UiTheme,
} from '../src/index.js';

afterEach(cleanup);

describe('@vanilla-web-starter/ui (pure imperative)', () => {
  it('disables ActionButton when onPress is absent and announces pending state', async () => {
    const onPress = vi.fn();
    let handle!: ReturnType<typeof createActionButton>;
    render(() => {
      handle = createActionButton({ label: 'Save', pendingLabel: 'Saving', onPress });
      return handle.element;
    });
    const btn = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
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
    let view!: ReturnType<typeof createAsyncContent>;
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
      let notify!: (text: string) => void;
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
    const values: string[] = [];
    let field!: ReturnType<typeof createNoteInput>;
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
    (box as HTMLTextAreaElement).setSelectionRange(1, 1);
    field.update({
      value: 'hello world',
      onChange: () => {},
      label: 'Note',
      hint: 'Type...',
      errorMessage: 'Required field',
    });
    expect((box as HTMLTextAreaElement).selectionStart).toBe(1);
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Required field')).toBeTruthy();
  });

  it('preserves focus inside AsyncContent when loading finishes', () => {
    let view!: ReturnType<typeof createAsyncContent>;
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
});
