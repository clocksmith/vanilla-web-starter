import { afterEach, describe, expect, it, vi } from '../../../tool/browser_test_lib.mjs';
import {
  batch,
  createScope,
  createSignal,
  el,
  keyedList,
  mount,
  nextId,
  setAttr,
  setChildren,
  setInputValue,
  setStyle,
  svg,
  SVG_NS,
} from '../src/index.mjs';
import { cleanup, render } from '../src/testing.mjs';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('@vanilla-web-starter/dom (pure imperative)', () => {
  it('creates real HTML & SVG elements with attributes, ARIA false preservation, styles, and events', () => {
    const clicks = [];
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
    const order = [];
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
    const seen = [];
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

  it('supports extended HTML properties (range/checkbox/details/link/capture) cleanly', () => {
    const phases = [];
    const childBtn = el(
      'button',
      {
        type: 'button',
        on: { click: () => phases.push('bubble') },
      },
      'tap',
    );
    const host = el(
      'div',
      {
        popover: 'manual',
        onCapture: { click: () => phases.push('capture') },
      },
      childBtn,
    );
    document.body.appendChild(host);
    childBtn.click();
    expect(phases).toEqual(['capture', 'bubble']);
    expect(host.getAttribute('popover')).toBe('manual');

    const range = el('input', { type: 'range', min: 10, max: 200, step: 5, value: 150 });
    expect(range.min).toBe('10');
    expect(range.max).toBe('200');
    expect(range.step).toBe('5');
    expect(range.value).toBe('150');

    const check = el('input', { type: 'checkbox', checked: true, name: 'agree', required: true });
    expect(check.checked).toBe(true);
    expect(check.name).toBe('agree');
    expect(check.required).toBe(true);

    const details = el('details', { open: true }, el('summary', null, 'Info'));
    expect(details.open).toBe(true);

    const link = el(
      'a',
      { href: '#x', target: '_blank', rel: 'noopener', download: 'a.json' },
      'get',
    );
    expect(link.getAttribute('href')).toBe('#x');
    expect(link.target).toBe('_blank');
    expect(link.download).toBe('a.json');
  });

  it('coalesces signal updates inside batch()', () => {
    const a = createSignal('a0');
    const b = createSignal('b0');
    const log = [];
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
    const disposed = [];
    const list = keyedList(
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
    const liB = ul.children[1];
    const btnB = liB.querySelector('button');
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

  it('rejects duplicate list keys before updating, creating or disposing any row', () => {
    const ul = el('ul');
    const calls = [];
    const list = keyedList(ul, (item) => item.id, (item) => {
      calls.push(['create', item.id]);
      const element = el('li', null, item.label);
      return {
        element,
        update(next) { calls.push(['update', next.id]); element.textContent = next.label; },
        dispose() { calls.push(['dispose', item.id]); },
      };
    });
    list.update([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]);
    const before = Array.from(ul.children);
    const count = calls.length;
    expect(() => list.update([{ id: 'a', label: 'changed' }, { id: 'a', label: 'duplicate' }])).toThrow('Duplicate keyedList key');
    expect(calls.length).toBe(count);
    expect(Array.from(ul.children)).toEqual(before);
    expect(ul.textContent).toBe('AB');
    expect(list.get('b').element).toBe(before[1]);
    list.dispose();
  });

  it('uses ordinary insertion for detached keyed list moves', () => {
    const ul = el('ul');
    Object.defineProperty(ul, 'moveBefore', { value: () => { throw new Error('detached'); } });
    const list = keyedList(ul, (id) => id, (id) => ({
      element: el('li', null, id), update() {},
    }));
    list.update(['a', 'b', 'c']);
    const before = list.get('a').element;
    list.update(['c', 'a', 'b']);
    expect(ul.textContent).toBe('cab');
    expect(ul.children[1]).toBe(before);
    list.dispose();
  });

  it('removes and disposes all omitted rows even if several cleanup callbacks fail', () => {
    const ul = el('ul');
    const disposed = [];
    const list = keyedList(ul, (id) => id, (id) => ({
      element: el('li', null, id), update() {},
      dispose() {
        disposed.push(id);
        if (id !== 'c') throw new Error(id);
      },
    }));
    list.update(['a', 'b', 'c', 'd']);
    expect(() => list.update(['d'])).toThrow('a');
    expect(disposed).toEqual(['a', 'b', 'c']);
    expect(ul.textContent).toBe('d');
    expect(list.get('a')).toBeUndefined();
    expect(list.get('c')).toBeUndefined();
    expect(() => list.dispose()).toThrow('d');
    expect(ul.children.length).toBe(0);
    expect(list.get('d')).toBeUndefined();
    list.dispose();
    expect(disposed).toEqual(['a', 'b', 'c', 'd']);
  });

  it('clears the whole list on dispose even when its first disposer throws', () => {
    const ul = el('ul');
    const cleaned = [];
    const list = keyedList(ul, (id) => id, (id) => ({
      element: el('li', null, id), update() {},
      dispose() {
        cleaned.push(id);
        if (id === 'a') throw new Error('first');
        if (id === 'b') throw new Error('second');
      },
    }));
    list.update(['a', 'b', 'c']);
    expect(() => list.dispose()).toThrow('first');
    expect(cleaned).toEqual(['a', 'b', 'c']);
    expect(ul.children.length).toBe(0);
    for (const id of ['a', 'b', 'c']) expect(list.get(id)).toBeUndefined();
    list.dispose();
    expect(cleaned).toEqual(['a', 'b', 'c']);
  });

  it('preserves focus and text selection when a focused row itself moves in keyedList', () => {
    for (const disableMoveBefore of [false, true]) {
      const ul = document.body.appendChild(el('ul'));
      if (disableMoveBefore) {
        Object.defineProperty(ul, 'moveBefore', { value: undefined, configurable: true });
      }
      const list = keyedList(
        ul,
        (item) => item.id,
        (item) => {
          const input = el('input', { type: 'text', value: item.text });
          return {
            element: el('li', null, input),
            update(next) {
              setInputValue(input, next.text);
            },
          };
        },
      );

      list.update([
        { id: 'a', text: 'Alpha' },
        { id: 'b', text: 'Beta' },
        { id: 'c', text: 'Gamma' },
      ]);
      const inputA = ul.children[0].querySelector('input');
      inputA.focus();
      inputA.setSelectionRange(1, 4);
      expect(document.activeElement).toBe(inputA);

      // Rotate ['a', 'b', 'c'] -> ['b', 'c', 'a']: 'a' is the node that moves.
      list.update([
        { id: 'b', text: 'Beta' },
        { id: 'c', text: 'Gamma' },
        { id: 'a', text: 'Alpha' },
      ]);
      expect(ul.children[2].querySelector('input')).toBe(inputA);
      expect(document.activeElement).toBe(inputA);
      expect(inputA.selectionStart).toBe(1);
      expect(inputA.selectionEnd).toBe(4);
      list.dispose();
      ul.remove();
    }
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

    // Remounting onto the same container disposes the prior scope and isolates old unmount().
    const host2 = document.createElement('div');
    const disposedFirst = vi.fn();
    const first = mount(host2, (scope) => {
      scope.onCleanup(disposedFirst);
      return el('p', null, 'first');
    });
    const second = mount(host2, () => el('p', null, 'second'));
    expect(disposedFirst).toHaveBeenCalledTimes(1);
    expect(host2.textContent).toBe('second');
    first.unmount();
    expect(host2.textContent).toBe('second');
    second.unmount();
    expect(host2.childNodes.length).toBe(0);

    // Synchronous self-disposal and null/undefined returns leave container empty.
    const emptySelf = mount(host2, (scope) => {
      scope.dispose();
      return el('p', null, 'stale');
    });
    expect(host2.childNodes.length).toBe(0);
    emptySelf.unmount();

    const emptyNull = mount(host2, () => undefined);
    expect(host2.childNodes.length).toBe(0);
    emptyNull.unmount();
  });

  it('keeps unchanged child nodes attached and preserves focus in setChildren', () => {
    const input = el('input', { type: 'text', value: 'hello' });
    const sibling = el('span', null, 'v1');
    const slot = el('div', null, input);
    document.body.appendChild(slot);
    input.focus();
    expect(document.activeElement).toBe(input);

    setChildren(slot, input, sibling);
    expect(document.activeElement).toBe(input);
    expect(slot.childNodes.length).toBe(2);

    setChildren(slot, input, sibling);
    expect(document.activeElement).toBe(input);
  });

  it('runs remaining scope cleanups even when one throws and rethrows the first error', () => {
    const scope = createScope();
    const order = [];
    scope.onCleanup(() => {
      order.push('first');
    });
    scope.onCleanup(() => {
      order.push('throwing');
      throw new Error('cleanup boom');
    });
    scope.onCleanup(() => {
      order.push('last');
    });

    expect(() => scope.dispose()).toThrow('cleanup boom');
    expect(order).toEqual(['last', 'throwing', 'first']);
    expect(() => scope.dispose()).not.toThrow();
  });

  it('skips redundant DOM attribute writes in setAttr when the value is unchanged', () => {
    const node = el('button', { attrs: { type: 'button' } });
    const setSpy = vi.spyOn(node, 'setAttribute');
    const removeSpy = vi.spyOn(node, 'removeAttribute');

    setAttr(node, 'type', 'button');
    setAttr(node, 'aria-expanded', false);
    setAttr(node, 'aria-expanded', false);
    setAttr(node, 'data-missing', undefined);
    setAttr(node, 'hidden', false);

    expect(setSpy).toHaveBeenCalledTimes(1);
    expect(setSpy).toHaveBeenCalledWith('aria-expanded', 'false');
    expect(removeSpy).not.toHaveBeenCalled();
  });

  it('applies select value after appending options and cleans up container if testing render throws', () => {
    const select = el(
      'select',
      { value: 'b' },
      el('option', { value: 'a' }, 'A'),
      el('option', { value: 'b' }, 'B'),
    );
    expect(select.value).toBe('b');

    const beforeCount = document.body.children.length;
    expect(() =>
      render(() => {
        throw new Error('render boom');
      }),
    ).toThrow('render boom');
    expect(document.body.children.length).toBe(beforeCount);
  });

  it('flushes changed signals even when batch body throws and continues past throwing subscribers', () => {
    const sigA = createSignal(0);
    const sigB = createSignal(0);
    const seenA = [];
    const seenB = [];
    sigA.subscribe((v) => seenA.push(v));
    sigB.subscribe((v) => seenB.push(v));

    expect(() =>
      batch(() => {
        sigA.set(1);
        throw new Error('batch body failed');
      }),
    ).toThrow('batch body failed');
    expect(seenA).toEqual([1]);

    sigA.subscribe(() => {
      throw new Error('listener boom');
    });
    expect(() =>
      batch(() => {
        sigA.set(2);
        sigB.set(2);
      }),
    ).toThrow('listener boom');
    expect(seenB).toEqual([2]);
  });

  it('halts unbatched and batched signal feedback loops without poisoning subsequent updates', () => {
    const a = createSignal(0);
    const b = createSignal(0);
    let steps = 0;
    const offA = a.subscribe((v) => {
      steps += 1;
      b.set(v + 1);
    });
    const offB = b.subscribe((v) => {
      steps += 1;
      a.set(v + 1);
    });

    expect(() => a.set(1)).toThrow(/cycle/i);
    expect(steps).toBeLessThan(250);

    offA();
    offB();

    const cleanLog = [];
    a.subscribe((v) => cleanLog.push(v));
    a.set(999);
    expect(cleanLog).toEqual([999]);

    const c = createSignal(0);
    const d = createSignal(0);
    const offC = c.subscribe((v) => d.set(v + 1));
    const offD = d.subscribe((v) => c.set(v + 1));
    expect(() => batch(() => c.set(1))).toThrow(/cycle/i);
    offC();
    offD();

    batch(() => c.set(500));
    expect(c.get()).toBe(500);
  });

  it('unsubscribes immediately if synchronous subscribe callback disposes the scope', () => {
    const scope = createScope();
    const unsub = vi.fn();
    const listener = vi.fn();
    let emit;

    scope.subscribe((fn) => {
      emit = fn;
      scope.dispose();
      fn();
      return unsub;
    }, listener);

    expect(scope.disposed).toBe(true);
    expect(unsub).toHaveBeenCalledTimes(1);
    expect(listener).not.toHaveBeenCalled();
    emit?.();
    expect(listener).not.toHaveBeenCalled();
  });

  it('always clears mounted DOM even when unmount or failed mount cleanup throws', () => {
    const host = document.createElement('div');
    const handle = mount(host, (scope) => {
      scope.onCleanup(() => {
        throw new Error('unmount boom');
      });
      return el('p', null, 'mounted');
    });
    expect(host.textContent).toBe('mounted');
    expect(() => handle.unmount()).toThrow('unmount boom');
    expect(host.childNodes.length).toBe(0);

    const failHost = document.createElement('div');
    expect(() =>
      mount(failHost, (scope) => {
        failHost.appendChild(el('span', null, 'partial'));
        scope.onCleanup(() => {
          throw new Error('cleanup boom');
        });
        throw new Error('build boom');
      }),
    ).toThrow('build boom');
    expect(failHost.childNodes.length).toBe(0);
  });

  it('aborts scope.signal and cancels timeout, interval, and raf deterministically on dispose', () => {
    vi.useFakeTimers();
    try {
      const scope = createScope();
      const abortListener = vi.fn();
      scope.signal.addEventListener('abort', abortListener);

      const onTimeout = vi.fn();
      const onInterval = vi.fn();
      const onRaf = vi.fn();
      scope.timeout(onTimeout, 100);
      scope.interval(onInterval, 50);
      scope.raf(onRaf);

      vi.advanceTimersByTime(100);
      expect(onTimeout).toHaveBeenCalledTimes(1);
      expect(onInterval).toHaveBeenCalledTimes(2);

      const pendingTimeout = vi.fn();
      scope.timeout(pendingTimeout, 200);
      scope.dispose();

      expect(scope.signal.aborted).toBe(true);
      expect(abortListener).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(500);
      expect(onInterval).toHaveBeenCalledTimes(2);
      expect(pendingTimeout).not.toHaveBeenCalled();

      // Already-disposed scope exposes an already-aborted signal and no-ops timers.
      expect(scope.signal.aborted).toBe(true);
      const deadFn = vi.fn();
      scope.timeout(deadFn, 10);
      scope.interval(deadFn, 10);
      scope.raf(deadFn);
      vi.advanceTimersByTime(50);
      expect(deadFn).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
