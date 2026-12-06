/**
 * A value with listeners. It is the one place a screen's state lives outside React: services
 * write to it, components read slices of it (`useStoreSelector` in the ui package). Replace the
 * value, never mutate it, so a listener can tell what changed by comparing references.
 */

/** Creates a store. A `T` that is itself a function must be set through an updater. */
export function createStore   (initial) {
  let value = initial;
  const listeners = new Set            ();
  return {
    get: () => value,
    set(next) {
      const resolved = typeof next === 'function' ? (next)(value) : next;
      if (Object.is(resolved, value)) return;
      value = resolved;
      // A copy, so a listener may subscribe or unsubscribe while being notified.
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The part of `AbortSignal` this module needs, so it compiles without browser types. */

/**
 * Loads a snapshot and follows live events without losing or reordering any. It subscribes
 * first and holds the events that arrive while the snapshot loads; then it applies the snapshot,
 * then the held events in order, then each later event as it arrives.
 *
 * Returns `stop`. After `stop` no callback runs again, including for a load still in flight, so
 * starting a second follow after stopping the first can never show the first one's late result.
 */
export function followAfterLoad                 (
  options,
) {
  const { load, subscribe, onSnapshot, onEvent, onError, signal } = options;
  let stopped = false;
  let held                 = [];
  let unsubscribe                      = null;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    held = null;
    unsubscribe?.();
  };
  if (signal?.aborted) return stop;
  signal?.addEventListener('abort', stop, { once: true });

  unsubscribe = subscribe((event) => {
    if (stopped) return;
    if (held) held.push(event);
    else onEvent(event);
  });
  // `subscribe` may have reported an abort synchronously.
  if (stopped) {
    unsubscribe();
    return stop;
  }

  load().then(
    (snapshot) => {
      if (stopped) return;
      onSnapshot(snapshot);
      // By index: an event raised while replaying joins the end of the queue and keeps its place.
      const queue = held ?? [];
      for (let i = 0; i < queue.length && !stopped; i += 1) onEvent(queue[i]         );
      held = null;
    },
    (error) => {
      if (stopped) return;
      stop();
      onError?.(error);
    },
  );
  return stop;
}
