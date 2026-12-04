// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createScope,
  createSignal,
  el,
  keyedList,
  mount,
  nextId,
  setAttr,
  setStyle,
} from '../src/index.js';
import { cleanup, render } from '../src/testing.js';

afterEach(cleanup);

describe('@vanilla-web-starter/dom (pure imperative)', () => {
  it('creates real DOM elements with attributes, styles, datasets, and events', () => {
    const clicks: string[] = [];
    const button = el(
      'button',
      {
        type: 'button',
        className: 'btn',
        dataset: { active: true },
        attrs: { 'aria-label': 'Save', 'aria-busy': false },
        style: { '--ui-seed': '#123456' },
        on: { click: () => clicks.push('clicked') },
      },
      'Save',
    );
    expect(button).toBeInstanceOf(HTMLButtonElement);
    expect(button.className).toBe('btn');
    expect(button.dataset.active).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Save');
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(button.style.getPropertyValue('--ui-seed')).toBe('#123456');
    button.click();
    expect(clicks).toEqual(['clicked']);

    setAttr(button, 'aria-busy', true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    setStyle(button, { '--ui-seed': undefined });
    expect(button.style.getPropertyValue('--ui-seed')).toBe('');
  });

  it('disposes hierarchical scopes, DOM listeners, and store subscriptions deterministically', () => {
    const order: string[] = [];
    const parent = createScope();
    parent.onCleanup(() => order.push('parent'));
    const child = parent.child();
    child.onCleanup(() => order.push('child'));

    const target = el('button', { type: 'button' }, 'go');
    const onClick = vi.fn();
    child.listen(target, 'click', onClick);

    const signal = createSignal(0);
    const seen: number[] = [];
    child.subscribe(
      (fn) => signal.subscribe(() => fn()),
      () => seen.push(signal.get()),
    );

    target.click();
    signal.set(1);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([1]);

    parent.dispose();
    expect(parent.disposed).toBe(true);
    expect(child.disposed).toBe(true);
    expect(order).toEqual(['child', 'parent']);

    target.click();
    signal.set(2);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([1]);
  });

  it('updates keyed lists in place without recreating surviving DOM nodes', () => {
    const ul = el('ul');
    const disposed: string[] = [];
    const list = keyedList<{ id: string; label: string }>(
      ul,
      (item) => item.id,
      (item) => {
        const li = el('li', null, item.label);
        return {
          element: li,
          update(next) {
            li.textContent = next.label;
          },
          dispose() {
            disposed.push(item.id);
          },
        };
      },
    );

    list.update([
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Beta' },
    ]);
    const firstA = ul.children[0];
    const firstB = ul.children[1];
    expect(ul.textContent).toBe('AlphaBeta');

    list.update([
      { id: 'b', label: 'Beta 2' },
      { id: 'a', label: 'Alpha 2' },
      { id: 'c', label: 'Gamma' },
    ]);
    expect(ul.children[0]).toBe(firstB);
    expect(ul.children[1]).toBe(firstA);
    expect(ul.textContent).toBe('Beta 2Alpha 2Gamma');

    list.update([{ id: 'b', label: 'Beta 2' }]);
    expect(disposed.sort()).toEqual(['a', 'c']);
    list.dispose();
    expect(disposed.sort()).toEqual(['a', 'b', 'c']);
  });

  it('mounts, cleans up on throw, and generates unique ids', () => {
    expect(nextId()).not.toBe(nextId());
    const cleaned = vi.fn();
    const host = document.createElement('div');
    expect(() =>
      mount(host, (scope) => {
        scope.onCleanup(cleaned);
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(cleaned).toHaveBeenCalledTimes(1);
    expect(host.childNodes.length).toBe(0);

    const { container, unmount } = render(() => el('p', null, 'hello'));
    expect(container.textContent).toBe('hello');
    unmount();
    expect(container.isConnected).toBe(false);
  });
});
