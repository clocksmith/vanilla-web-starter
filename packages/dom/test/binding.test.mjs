import { describe, expect, it, vi } from '../../../tool/browser_test_lib.mjs';
import {
  batch,
  createEmitter,
  createScope,
  createSignal,
  el,
  keyedList,
  shallowEqual,
} from '../src/index.mjs';

describe('scope.bind', () => {
  it('applies the selection once at once, then only when it changes', () => {
    const scope = createScope();
    const store = createSignal({ count: 1, label: 'a' });
    const apply = vi.fn();
    scope.bind(store, (state) => state.count, apply);
    expect(apply.mock.calls).toEqual([[1, undefined]]);

    store.set({ count: 1, label: 'b' });
    expect(apply).toHaveBeenCalledTimes(1);

    store.set({ count: 2, label: 'b' });
    expect(apply.mock.calls[1]).toEqual([2, 1]);
  });

  it('lets several views read one store without a central refresh function', () => {
    const scope = createScope();
    const store = createSignal({ title: 'Draft', unread: 0 });
    const heading = el('h1');
    const badge = el('output');
    scope.bind(
      store,
      (state) => state.title,
      (title) => (heading.textContent = title),
    );
    scope.bind(
      store,
      (state) => state.unread,
      (unread) => (badge.textContent = String(unread)),
    );
    store.set((state) => ({ ...state, unread: 3 }));
    expect(heading.textContent).toBe('Draft');
    expect(badge.textContent).toBe('3');
  });

  it('stops when its scope is disposed and when its own disposer runs', () => {
    const store = createSignal(0);
    const scope = createScope();
    const first = vi.fn();
    const second = vi.fn();
    const off = scope.bind(store, (n) => n, first);
    scope.bind(store, (n) => n, second);
    off();
    store.set(1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
    scope.dispose();
    store.set(2);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('does nothing on a disposed scope', () => {
    const scope = createScope();
    scope.dispose();
    const apply = vi.fn();
    scope.bind(createSignal(1), (n) => n, apply);
    expect(apply).not.toHaveBeenCalled();
  });

  it('does not apply when disposed synchronously during select or subscribe', () => {
    const fromSelect = createScope();
    const subscribeSpy = vi.fn(() => () => {});
    const applyFromSelect = vi.fn();
    fromSelect.bind(
      { get: () => 1, subscribe: subscribeSpy },
      (n) => {
        fromSelect.dispose();
        return n;
      },
      applyFromSelect,
    );
    expect(subscribeSpy).not.toHaveBeenCalled();
    expect(applyFromSelect).not.toHaveBeenCalled();

    const fromSubscribe = createScope();
    const unsubDirect = vi.fn();
    const applyFromSubscribe = vi.fn();
    fromSubscribe.bind(
      {
        get: () => 1,
        subscribe() {
          fromSubscribe.dispose();
          return unsubDirect;
        },
      },
      (n) => n,
      applyFromSubscribe,
    );
    expect(unsubDirect).toHaveBeenCalledTimes(1);
    expect(applyFromSubscribe).not.toHaveBeenCalled();

    const fromSyncNotify = createScope();
    const unsubSync = vi.fn();
    const applyFromSyncNotify = vi.fn();
    let value = 1;
    fromSyncNotify.bind(
      {
        get: () => value,
        subscribe(listener) {
          value = 2;
          listener();
          return unsubSync;
        },
      },
      (n) => {
        if (n === 2) fromSyncNotify.dispose();
        return n;
      },
      applyFromSyncNotify,
    );
    expect(unsubSync).toHaveBeenCalledTimes(1);
    expect(applyFromSyncNotify).not.toHaveBeenCalled();

    const fromUpdateSelect = createScope();
    const store = createSignal(1);
    const applyFromUpdateSelect = vi.fn();
    fromUpdateSelect.bind(
      store,
      (n) => {
        if (n === 2) fromUpdateSelect.dispose();
        return n;
      },
      applyFromUpdateSelect,
    );
    store.set(2);
    expect(applyFromUpdateSelect.mock.calls).toEqual([[1, undefined]]);
  });

  it('skips rebuilt arrays and objects when given shallowEqual', () => {
    const scope = createScope();
    const store = createSignal({ ids: ['a', 'b'], other: 0 });
    const apply = vi.fn();
    scope.bind(store, (state) => state.ids.filter(Boolean), apply, shallowEqual);
    store.set((state) => ({ ...state, other: 1 }));
    expect(apply).toHaveBeenCalledTimes(1);
    store.set((state) => ({ ...state, ids: ['a'] }));
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('runs once for several writes inside a batch', () => {
    const scope = createScope();
    const store = createSignal(0);
    const apply = vi.fn();
    scope.bind(store, (n) => n, apply);
    batch(() => {
      store.set(1);
      store.set(2);
    });
    expect(apply.mock.calls).toEqual([
      [0, undefined],
      [2, 0],
    ]);
  });

  it('applies once with the newest value when the source notifies during subscribe', () => {
    let state = 'idle';
    const store = {
      get: () => state,
      subscribe(listener) {
        state = 'loading';
        listener();
        return () => {};
      },
    };
    const apply = vi.fn();
    createScope().bind(store, (s) => s, apply);
    expect(apply.mock.calls).toEqual([['loading', undefined]]);
  });

  it('works with an app store that only exposes get and subscribe', () => {
    const changed = createEmitter();
    let state = { open: 't1' };
    const store = { get: () => state, subscribe: changed.subscribe };
    const scope = createScope();
    const seen           = [];
    scope.bind(
      store,
      (s) => s.open,
      (open) => seen.push(open),
    );
    state = { open: 't2' };
    changed.emit();
    expect(seen).toEqual(['t1', 't2']);
  });
});

describe('createEmitter and scope.subscribe', () => {
  it('delivers typed events and stops on dispose', () => {

    const changes = createEmitter        ();
    const scope = createScope();
    const seen           = [];
    scope.subscribe(changes.subscribe, (change) => seen.push(change));
    changes.emit({ type: 'row', id: 'r1' });
    scope.dispose();
    changes.emit({ type: 'total' });
    expect(seen).toEqual([{ type: 'row', id: 'r1' }]);
  });

  it('calls every listener even when one throws, then rethrows the first error', () => {
    const events = createEmitter        ();
    const later = vi.fn();
    events.subscribe(() => {
      throw new Error('first');
    });
    events.subscribe(later);
    expect(() => events.emit(1)).toThrow('first');
    expect(later).toHaveBeenCalledWith(1);
  });

  it('does not call a listener removed during the same emit', () => {
    const events = createEmitter();
    const second = vi.fn();
    let offSecond = () => {};
    events.subscribe(() => offSecond());
    offSecond = events.subscribe(second);
    events.emit();
    expect(second).not.toHaveBeenCalled();
  });
});

describe('keyedList.get', () => {
  it('returns the live row so one row can be updated without a list pass', () => {
    const container = el('ul');
    const list = keyedList(
      container,
      (item) => item.id,
      (item) => {
        const element = el('li', {}, item.text);
        return {
          element,
          update: (next) => (element.textContent = next.text),
          append: (more) => element.append(more),
        };
      },
    );
    list.update([
      { id: 'a', text: 'one' },
      { id: 'b', text: 'two' },
    ]);
    list.get('b')?.append(' more');
    expect(container.children[1]?.textContent).toBe('two more');
    expect(list.get('missing')).toBeUndefined();
    list.update([{ id: 'a', text: 'one' }]);
    expect(list.get('b')).toBeUndefined();
  });
});

describe('shallowEqual', () => {
  it('compares one level of arrays and objects', () => {
    expect(shallowEqual([1, 2], [1, 2])).toBe(true);
    expect(shallowEqual([1, 2], [1, 3])).toBe(false);
    expect(shallowEqual({ a: 1 }, { a: 1 })).toBe(true);
    expect(shallowEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(shallowEqual([1], { 0: 1 })).toBe(false);
    expect(shallowEqual(null, {})).toBe(false);
  });
});
