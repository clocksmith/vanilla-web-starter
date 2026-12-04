// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  batch,
  createScope,
  createSignal,
  el,
  keyedList,
  mount,
  nextId,
  setAttr,
  setInputValue,
  setStyle,
  svg,
  SVG_NS,
} from '../src/index.js';
import { cleanup, render } from '../src/testing.js';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('@vanilla-web-starter/dom (pure imperative)', () => {
  it('creates real HTML & SVG elements with attributes, ARIA false preservation, styles, and events', () => {
    const clicks: string[] = [];
    const button = el(
      'button',
      {
        type: 'button',
        className: 'btn',
        dataset: { active: true },
        attrs: { 'aria-label': 'Save', 'aria-checked': false, 'aria-busy': undefined },
        style: { '--ui-seed': '#123456' },
        on: { click: () => clicks.push('clicked') },
      },
      'Save',
    );
    expect(button).toBeInstanceOf(HTMLButtonElement);
    expect(button.className).toBe('btn');
    expect(button.dataset.active).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Save');
    expect(button.getAttribute('aria-checked')).toBe('false');
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(button.style.getPropertyValue('--ui-seed')).toBe('#123456');
    button.click();
    expect(clicks).toEqual(['clicked']);

    setAttr(button, 'aria-busy', true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    setAttr(button, 'aria-busy', false);
    expect(button.getAttribute('aria-busy')).toBe('false');
    setStyle(button, { '--ui-seed': undefined });
    expect(button.style.getPropertyValue('--ui-seed')).toBe('');

    const icon = svg(
      'svg',
      { attrs: { viewBox: '0 0 16 16' } },
      svg('path', { attrs: { d: 'M0 0' } }),
    );
    expect(icon.namespaceURI).toBe(SVG_NS);
    expect(icon.firstElementChild?.namespaceURI).toBe(SVG_NS);
    expect(icon.firstElementChild?.getAttribute('d')).toBe('M0 0');
  });

  it('disposes hierarchical scopes deterministically and detaches early-disposed child scopes', () => {
    const order: string[] = [];
    const parent = createScope();
    parent.onCleanup(() => order.push('parent'));
    const child = parent.child();
    child.onCleanup(() => order.push('child'));

    const earlyChild = parent.child();
    const earlySpy = vi.fn();
    earlyChild.onCleanup(earlySpy);
    earlyChild.dispose();
    expect(earlySpy).toHaveBeenCalledTimes(1);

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
    expect(earlySpy).toHaveBeenCalledTimes(1);

    target.click();
    signal.set(2);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([1]);
  });

  it('coalesces signal updates inside batch()', () => {
    const a = createSignal('a0');
    const b = createSignal('b0');
    const log: string[] = [];
    a.subscribe((v) => log.push(`a:${v}`));
    b.subscribe((v) => log.push(`b:${v}`));

    batch(() => {
      a.set('a1');
      a.set('a2');
      b.set('b1');
      expect(log).toEqual([]);
    });

    expect(log).toEqual(['a:a2', 'b:b1']);
  });

  it('updates keyed lists with LIS moves without dropping focus on surviving items', () => {
    const ul = document.body.appendChild(el('ul'));
    const disposed: string[] = [];
    const list = keyedList<{ id: string; label: string }>(
      ul,
      (item) => item.id,
      (item) => {
        const btn = el('button', { type: 'button' }, item.label);
        const li = el('li', null, btn);
        return {
          element: li,
          update(next) {
            btn.textContent = next.label;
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
      { id: 'c', label: 'Gamma' },
    ]);
    const liB = ul.children[1]!;
    const btnB = liB.querySelector('button')!;
    btnB.focus();
    expect(document.activeElement).toBe(btnB);

    // Rotate ['a', 'b', 'c'] -> ['b', 'c', 'a']: LIS is ['b', 'c'], so only 'a' moves and focus on btnB stays intact.
    list.update([
      { id: 'b', label: 'Beta 2' },
      { id: 'c', label: 'Gamma 2' },
      { id: 'a', label: 'Alpha 2' },
    ]);
    expect(ul.children[0]).toBe(liB);
    expect(document.activeElement).toBe(btnB);
    expect(ul.textContent).toBe('Beta 2Gamma 2Alpha 2');

    list.update([{ id: 'b', label: 'Beta 2' }]);
    expect(disposed.sort()).toEqual(['a', 'c']);
    list.dispose();
    expect(disposed.sort()).toEqual(['a', 'b', 'c']);
  });

  it('preserves caret position when updating a focused input via setInputValue', () => {
    const input = document.body.appendChild(el('input', { type: 'text', value: 'hello world' }));
    input.focus();
    input.setSelectionRange(5, 5);
    setInputValue(input, 'hello brave world');
    expect(input.value).toBe('hello brave world');
    expect(input.selectionStart).toBe(5);
    expect(input.selectionEnd).toBe(5);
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
