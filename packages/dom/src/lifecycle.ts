/**
 * Deterministic lifecycle scopes, minimal reactive signals, and root mounting.
 * Cleanup is explicit and hierarchical: disposing a parent scope disposes every child scope,
 * store subscription, timer, and DOM listener owned inside it.
 */

export type Disposer = () => void;

export type Scope = {
  readonly disposed: boolean;
  /** Registers a cleanup callback that runs in LIFO order when the scope disposes. */
  onCleanup(fn: Disposer): void;
  /** Attaches a DOM listener and removes it automatically when the scope disposes. */
  listen<K extends keyof HTMLElementEventMap>(
    target: EventTarget,
    type: K,
    listener: (event: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): Disposer;
  /** Subscribes to an external store (`(listener) => unsubscribe`) and unsubscribes on dispose. */
  subscribe(register: (listener: () => void) => Disposer, listener: () => void): Disposer;
  /** Creates a nested child scope that disposes automatically when this scope disposes. */
  child(): Scope;
  /** Disposes this scope and all its children. Safe to call more than once. */
  dispose(): void;
};

/** Creates a standalone cleanup scope. */
export function createScope(): Scope {
  let isDisposed = false;
  const cleanups: Disposer[] = [];

  const scope: Scope = {
    get disposed() {
      return isDisposed;
    },
    onCleanup(fn) {
      if (isDisposed) {
        fn();
        return;
      }
      cleanups.push(fn);
    },
    listen(target, type, listener, options) {
      const wrapped = listener as EventListener;
      target.addEventListener(type, wrapped, options);
      const off = () => target.removeEventListener(type, wrapped, options);
      scope.onCleanup(off);
      return off;
    },
    subscribe(register, listener) {
      if (isDisposed) return () => {};
      const unsub = register(() => {
        if (!isDisposed) listener();
      });
      scope.onCleanup(unsub);
      return unsub;
    },
    child() {
      const nested = createScope();
      scope.onCleanup(() => nested.dispose());
      return nested;
    },
    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      for (let i = cleanups.length - 1; i >= 0; i -= 1) {
        cleanups[i]!();
      }
      cleanups.length = 0;
    },
  };

  return scope;
}

export type Signal<T> = {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(listener: (value: T) => void): Disposer;
};

/** Minimal observable value cell. Notifies subscribers synchronously on `Object.is` change. */
export function createSignal<T>(initial: T): Signal<T> {
  let value = initial;
  const listeners = new Set<(v: T) => void>();
  return {
    get: () => value,
    set(next) {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(value) : next;
      if (Object.is(resolved, value)) return;
      value = resolved;
      for (const listener of [...listeners]) listener(value);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type MountHandle = {
  readonly unmount: () => void;
};

/**
 * Mounts an imperative view into `container`. Disposing the returned handle tears down the root
 * scope (and all nested scopes, listeners, and subscriptions) and clears `container`.
 */
export function mount(container: Element, build: (scope: Scope) => Node): MountHandle {
  const scope = createScope();
  try {
    const rootNode = build(scope);
    container.replaceChildren(rootNode);
  } catch (error) {
    scope.dispose();
    container.replaceChildren();
    throw error;
  }
  return {
    unmount() {
      scope.dispose();
      container.replaceChildren();
    },
  };
}
