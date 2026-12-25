import { createStore } from '../../core/src/index.mjs';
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

  it('unsubscribes a failed initial apply while preserving the original error', () => {
    const scope = createScope();
    const unsub = vi.fn(() => { throw new Error('cleanup'); });
    let listener;
    const apply = vi.fn(() => { throw new Error('apply'); });
    const source = { get: () => 1, subscribe: (fn) => { listener = fn; return unsub; } };
    expect(() => scope.bind(source, (n) => n, apply)).toThrow('apply');
    expect(unsub).toHaveBeenCalledTimes(1);
    expect(scope.disposed).toBe(false);
    listener();
    expect(apply).toHaveBeenCalledTimes(1);
    scope.dispose();
    expect(unsub).toHaveBeenCalledTimes(1);
  });

  it('owns each scoped apply separately and cleans up in LIFO order, including its returned disposer', () => {
    const scope = createScope();
    const source = createSignal({ value: 1 });
    const log = [];
    const children = [];
    const off = scope.bindScoped(source, (state) => state.value, (n, previous, update) => {
      children.push(update);
      log.push(['apply', n, previous]);
      update.onCleanup(() => log.push(['child', n]));
      return () => log.push(['return', n]);
    });
    source.set({ value: 1 });
    expect(children.length).toBe(1);
    source.set({ value: 2 });
    expect(children[0].disposed).toBe(true);
    expect(children[0].signal.aborted).toBe(true);
    expect(log).toEqual([
      ['apply', 1, undefined], ['return', 1], ['child', 1], ['apply', 2, 1],
    ]);
    off();
    off();
    source.set({ value: 3 });
    scope.dispose();
    expect(children[1].disposed).toBe(true);
    expect(log.slice(-2)).toEqual([['return', 2], ['child', 2]]);
    expect(log.length).toBe(6);
  });

  it('serializes reentrant scoped applies for a synchronous store', () => {
    const source = createStore(0);
    const scope = createScope();
    const log = [];
    scope.bindScoped(source, (n) => n, (n, previous, update) => {
      log.push(['start', n, previous]);
      update.onCleanup(() => log.push(['cleanup', n]));
      if (n === 0) {
        source.set(1);
        source.set(2);
        expect(update.disposed).toBe(false);
      }
      log.push(['end', n]);
    });
    expect(log).toEqual([
      ['start', 0, undefined], ['end', 0], ['cleanup', 0], ['start', 2, 0], ['end', 2],
    ]);
    scope.dispose();
    expect(log.at(-1)).toEqual(['cleanup', 2]);
  });

  it('tears down a scoped update on apply or cleanup failure without leaking subscriptions', () => {
    for (const failAt of ['initial', 'update', 'cleanup']) {
      const scope = createScope();
      const source = createSignal(0);
      const called = [];
      const cleaned = [];
      const bind = () => scope.bindScoped(source, (n) => n, (n, _previous, update) => {
        called.push(n);
        update.onCleanup(() => cleaned.push(n));
        if (failAt === 'cleanup') update.onCleanup(() => { throw new Error('cleanup failure'); });
        if ((n === 0 && failAt === 'initial') || (n === 1 && failAt === 'update')) {
          update.onCleanup(() => { throw new Error('secondary cleanup'); });
          throw new Error('apply failure');
        }
      });
      if (failAt === 'initial') expect(bind).toThrow('apply failure');
      else {
        bind();
        expect(() => source.set(1)).toThrow(failAt === 'cleanup' ? 'cleanup failure' : 'apply failure');
      }
      source.set(2);
      scope.dispose();
      expect(called).toEqual(failAt === 'update' ? [0, 1] : [0]);
      expect(cleaned).toEqual(called);
    }
  });

  it('cleans returned resources when a scoped apply disposes its owner synchronously', () => {
    const scope = createScope();
    const source = createSignal(1);
    const clean = vi.fn();
    const apply = vi.fn((_n, _previous, update) => {
      update.onCleanup(clean);
      scope.dispose();
      return clean;
    });
    scope.bindScoped(source, (n) => n, apply);
    expect(clean).toHaveBeenCalledTimes(2);
    source.set(2);
    expect(apply).toHaveBeenCalledTimes(1);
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

  it('leaves core stores synchronous inside DOM signal batches', () => {
    const source = createStore(0);
    const scope = createScope();
    const log = [];
    scope.bind(source, (n) => n, (n) => log.push(n));
    batch(() => {
      source.set(1);
      source.set(2);
      expect(log).toEqual([0, 1, 2]);
    });
    scope.dispose();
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
    const seen = [];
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
    const changes = createEmitter();
    const scope = createScope();
    const seen = [];
    scope.subscribe(changes.subscribe, (change) => seen.push(change));
    changes.emit({ type: 'row', id: 'r1' });
    scope.dispose();
    changes.emit({ type: 'total' });
    expect(seen).toEqual([{ type: 'row', id: 'r1' }]);
  });

  it('calls every listener even when one throws, then rethrows the first error', () => {
    const events = createEmitter();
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

describe('createSignal listeners', () => {
  it('does not call a listener removed by an earlier one in the same notification', () => {
    const signal = createSignal(0);
    const second = vi.fn();
    let offSecond = () => {};
    signal.subscribe(() => offSecond());
    offSecond = signal.subscribe(second);
    signal.set(1);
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
