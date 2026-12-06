import { Diagnostics } from './diagnostics.mjs';
import { AppFailure } from './failure.mjs';

let nextOwner = 0;

/**
 * Identifies one activation. Two keys are the same session only if they are the same object:
 * signing in to the same account again yields a new key. `id` is a string form for places that
 * need a primitive key; it is unique within the page and carries no account data.
 */
export class SessionKey {
           identity;
           generation;
           id;

  /** @internal Created only by SessionCoordinator. */
  constructor(identity, generation, owner) {
    this.identity = Object.freeze({ ...identity });
    this.generation = generation;
    this.id = `session-${owner}-${generation}`;
    Object.freeze(this);
  }
}

/** Internal controls for a handle, held only by the coordinator that created it. */

const controls = new WeakMap                               ();

/** A revocable capability. Check after each await before publishing or mutating. */
export class SessionHandle {
           key;
  #cleanups                 = [];
  #active = true;
  #closing                       = null;

  /** @internal Created only by SessionCoordinator. */
  constructor(key) {
    this.key = key;
    controls.set(this, {
      revoke: () => {
        this.#active = false;
      },
      close: () => {
        this.#active = false;
        if (this.#closing) return this.#closing;
        const closing = this.#drain().then(undefined, (error) => {
          if (this.#closing === closing) this.#closing = null;
          throw error;
        });
        return (this.#closing = closing);
      },
    });
  }

  get isActive() {
    return this.#active;
  }

  requireActive() {
    if (!this.#active) throw new AppFailure('sessionExpired');
  }

  /** Registers cleanup and returns an idempotent unregister callback for scope teardown. */
  registerCleanup(cleanup) {
    this.requireActive();
    const entry               = { fn: cleanup };
    this.#cleanups.push(entry);
    return () => {
      const index = this.#cleanups.indexOf(entry);
      if (index !== -1) this.#cleanups.splice(index, 1);
    };
  }

  async #drain() {
    let firstError;
    let failed = false;
    const pending = [...this.#cleanups].reverse();
    this.#cleanups = [];
    const retry                 = [];
    for (const entry of pending) {
      try {
        await entry.fn();
      } catch (error) {
        if (!failed) firstError = error;
        failed = true;
        retry.push(entry);
      }
    }
    // Preserve original LIFO registration order when failed cleanups are retried.
    this.#cleanups = retry.reverse();
    this.#closing = null;
    if (failed) throw new AppFailure('unexpected', { cause: firstError });
  }
}

const signedOut               = Object.freeze({ status: 'signedOut' });
const transitioning               = Object.freeze({ status: 'transitioning' });
const closed               = Object.freeze({ status: 'closed' });

/**
 * Owns the account boundary, not a backend's authentication protocol.
 *
 * Transitions revoke synchronously, serialize cleanup, and publish only the latest request.
 * Register resources (including credential cleanup) on the handle. App adapters must guard late
 * authentication and storage effects.
 */
export class SessionCoordinator {
           diagnostics;
           #owner = ++nextOwner;
           #listeners = new Set                 ();
           #doneCallbacks = new Set            ();
  #state               = signedOut;
  #current                       = null;
  #tail                = Promise.resolve();
  #disposing                       = null;
  #generation = 0;
  #disposed = false;

  constructor(options                                = {}) {
    this.diagnostics = options.diagnostics ?? new Diagnostics();
  }

  /** The current state. The same object is returned until the next transition. */
  get state() {
    return this.#state;
  }

  /** Delivers subsequent transitions. Arrow property so it can be passed as a callback. */
           subscribe = (listener) => {
    if (this.#disposed) return () => {};
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Replays the current state, then delivers subsequent transitions. `onDone` runs on dispose. */
  watch(listener, onDone) {
    listener(this.#state);
    const unsubscribe = this.subscribe(listener);
    if (onDone) {
      if (this.#disposed) onDone();
      else this.#doneCallbacks.add(onDone);
    }
    return () => {
      unsubscribe();
      if (onDone) this.#doneCallbacks.delete(onDone);
    };
  }

  activate(
    identity,
    options                                                          = {},
  ) {
    return this.#transition(identity, options.prepare);
  }

  signOut() {
    return this.#transition(null, undefined);
  }

  #transition(
    identity,
    prepare,
  ) {
    if (this.#disposed) return Promise.reject(new Error('SessionCoordinator is closed'));
    const generation = ++this.#generation;
    if (this.#current) controls.get(this.#current)?.revoke();
    let publishFailed = false;
    let publishError;
    try {
      this.#publish(transitioning);
    } catch (error) {
      publishFailed = true;
      publishError = error;
    }
    const work = this.#tail.then(async () => {
      try {
        if (this.#current) await controls.get(this.#current)?.close();
        this.#current = null;
        if (this.#disposed || generation !== this.#generation) return;
        if (identity === null) {
          this.#publish(signedOut);
          this.diagnostics.record({ operation: 'sessionTransition', outcome: 'succeeded' });
          return;
        }
        const handle = new SessionHandle(new SessionKey(identity, generation, this.#owner));
        this.#current = handle;
        await prepare?.(handle);
        if (this.#disposed || generation !== this.#generation) return;
        handle.requireActive();
        this.#publish(Object.freeze({ status: 'ready', session: handle }));
        this.diagnostics.record({ operation: 'sessionTransition', outcome: 'succeeded' });
      } catch (error) {
        if (this.#current) controls.get(this.#current)?.revoke();
        const failure =
          error instanceof AppFailure ? error : new AppFailure('unexpected', { cause: error });
        if (!this.#disposed && generation === this.#generation) {
          this.diagnostics.record({
            operation: 'sessionTransition',
            outcome: 'failed',
            failure: failure.kind,
          });
          try {
            this.#publish(Object.freeze({ status: 'failed', failure }));
          } catch {
            // Preserve the transition failure after recording diagnostics.
          }
        }
        throw failure;
      }
    });
    const operation = work.then(() => {
      if (publishFailed) throw publishError;
    });
    this.#tail = operation.then(
      () => {},
      () => {},
    );
    return operation;
  }

  #publish(state) {
    this.#state = state;
    let failed = false;
    let firstError;
    for (const listener of [...this.#listeners]) {
      if (!this.#listeners.has(listener)) continue;
      try {
        listener(state);
      } catch (error) {
        if (!failed) {
          failed = true;
          firstError = error;
        }
      }
    }
    if (failed) throw firstError;
  }

  /** Revokes immediately; callers await cleanup before tearing down storage. */
  dispose() {
    if (this.#disposing) return this.#disposing;
    this.#disposed = true;
    ++this.#generation;
    if (this.#current) controls.get(this.#current)?.revoke();
    let publishFailed = false;
    let publishError;
    const disposing = (async () => {
      await this.#tail;
      return this.#finishDisposal(
        publishFailed ? { failed: true, error: publishError } : { failed: false },
      );
    })().then(undefined, (error) => {
      // Allow callers to retry dispose() if cleanup or teardown threw.
      if (this.#disposing === disposing) this.#disposing = null;
      throw error;
    });
    this.#disposing = disposing;
    try {
      this.#publish(closed);
    } catch (error) {
      publishFailed = true;
      publishError = error;
    }
    return disposing;
  }

  async #finishDisposal(publishOutcome) {
    let cleanupFailed = false;
    let cleanupError;
    let doneFailed = false;
    let doneError;
    try {
      if (this.#current) await controls.get(this.#current)?.close();
      this.#current = null;
    } catch (error) {
      cleanupFailed = true;
      cleanupError = error;
    } finally {
      this.#listeners.clear();
      const done = [...this.#doneCallbacks];
      this.#doneCallbacks.clear();
      for (const callback of done) {
        try {
          callback();
        } catch (error) {
          if (!doneFailed) {
            doneFailed = true;
            doneError = error;
          }
        }
      }
    }
    if (cleanupFailed) throw cleanupError;
    if (publishOutcome.failed) throw publishOutcome.error;
    if (doneFailed) throw doneError;
  }
}
