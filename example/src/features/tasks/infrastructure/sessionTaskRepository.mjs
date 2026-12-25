import { AppFailure, Diagnostics, failureKindOf } from '../../../../../packages/core/src/index.mjs';
import { completeTask, isCompletion } from '../domain/task.mjs';

/**
 * The example's feature policy for one session: caching, optimistic completion, idempotent retry
 * and conflict handling. It intentionally lives outside core and ui.
 *
 * Every public method is an arrow property so it can be passed directly as a callback.
 */
export class SessionTaskRepository {
  #session;
  #api;
  #newOperationId;
  #diagnostics;
  #listeners = new Set();
  #confirmed = new Map();
  #operations = new Map();
  #inFlight = new Map();
  #readFailures = new Map();
  #failures = new Map();
  #readGenerations = new Map();
  #readControllers = new Map();
  #loading = new Set();
  #unregisterCleanup;
  #ids = [];
  #listLoaded = false;
  #listLoading = false;
  #listFailure;
  #listGeneration = 0;
  #listController = null;
  #mutationGeneration = 0;
  #closed = false;
  // Snapshots are rebuilt only after a change, so readers get a stable object between changes.
  #version = 0;
  #listCache = null;
  #taskCache = new Map();

  constructor(options) {
    this.#session = options.session;
    this.#api = options.api;
    this.#newOperationId = options.newOperationId;
    this.#diagnostics = options.diagnostics ?? new Diagnostics();
    // The session closes this repository even if composition forgets to.
    this.#unregisterCleanup = this.#session.registerCleanup(this.close);
  }

  get subscriberCount() {
    return this.#listeners.size;
  }

  get isClosed() {
    return this.#closed;
  }

  get #active() {
    return !this.#closed && this.#session.isActive;
  }

  #requireActive() {
    this.#session.requireActive();
    if (this.#closed) throw new AppFailure('sessionExpired');
  }

  /**
   * Never throws. A view that fails must not stop a request from being sent, leave it pending, or
   * hide the change from other views; its error is reported as an unhandled rejection.
   */
  #emit() {
    if (!this.#active) return;
    this.#version++;
    for (const listener of [...this.#listeners]) {
      if (!this.#listeners.has(listener)) continue;
      try {
        listener();
      } catch (error) {
        void Promise.reject(error);
      }
    }
  }

  #watch(onChange, ensureLoaded) {
    // A closed or revoked repository delivers nothing and counts no subscriber.
    if (!this.#active) return () => {};
    this.#listeners.add(onChange);
    ensureLoaded();
    return () => {
      this.#listeners.delete(onChange);
    };
  }

  watchList = (onChange) =>
    this.#watch(onChange, () => {
      if (!this.#listLoaded && !this.#listLoading) void this.refreshList().catch(() => {});
    });

  watch = (id, onChange) =>
    this.#watch(onChange, () => {
      if (!this.#confirmed.has(id) && !this.#loading.has(id)) void this.refresh(id).catch(() => {});
    });

  listSnapshot = () => {
    if (this.#listCache?.version !== this.#version) {
      const value = {
        sessionKey: this.#session.key,
        tasks: this.#ids.map((id) => this.snapshot(id)),
        loading: this.#listLoading,
        loaded: this.#listLoaded,
        ...(this.#listFailure ? { failure: this.#listFailure } : {}),
      };
      this.#listCache = { version: this.#version, value };
    }
    return this.#listCache.value;
  };

  snapshot = (id) => {
    const cached = this.#taskCache.get(id);
    if (cached?.version === this.#version) return cached.value;
    const confirmed = this.#confirmed.get(id);
    const pending = this.#inFlight.has(id);
    const operation = this.#operations.get(id);
    const readFailure = this.#readFailures.get(id);
    const failure = this.#failures.get(id);
    // While a completion is in flight, show its result optimistically.
    const task =
      pending && operation && confirmed ? completeTask(confirmed, operation.note) : confirmed;
    const value = {
      sessionKey: this.#session.key,
      ...(task ? { task } : {}),
      loading: this.#loading.has(id),
      pending,
      needsRetry: operation !== undefined && !pending,
      ...(operation ? { pendingNote: operation.note } : {}),
      ...(readFailure ? { readFailure } : {}),
      ...(failure ? { failure } : {}),
    };
    this.#taskCache.set(id, { version: this.#version, value });
    return value;
  };

  /** A server response never replaces a newer revision already held. */
  #merge(task) {
    const current = this.#confirmed.get(task.id);
    if (!current || task.revision > current.revision) this.#confirmed.set(task.id, task);
    const latest = this.#confirmed.get(task.id);
    // If the server confirms the task is completed (e.g. after a refresh following a lost reply),
    // clear matching retry state or surface conflict if someone else completed it differently.
    if (latest?.completed && !this.#inFlight.has(task.id)) {
      const pendingOp = this.#operations.get(task.id);
      this.#operations.delete(task.id);
      if (pendingOp && latest.note !== pendingOp.note) {
        this.#failures.set(task.id, 'conflict');
      } else {
        this.#failures.delete(task.id);
      }
    }
  }

  refreshList = async () => {
    this.#requireActive();
    const generation = ++this.#listGeneration;
    const previous = this.#listController;
    const controller = new AbortController();
    this.#listController = controller;
    const mutation = this.#mutationGeneration;
    const startedAt = Date.now();
    this.#listLoading = true;
    this.#listFailure = undefined;
    const current = () => this.#active && generation === this.#listGeneration;
    previous?.abort();
    try {
      if (!current()) return;
      this.#emit();
      if (!current()) return;
      const tasks = await this.#api.list(controller.signal);
      // A plugin may ignore abort; only the latest generation can publish.
      if (!current()) return;
      for (const task of tasks) this.#merge(task);
      // A stale list still populates initial list membership so first load never stays blank,
      // while confirmed revisions are protected by #merge().
      if (mutation === this.#mutationGeneration || !this.#listLoaded) {
        this.#ids = [...new Set(tasks.map((task) => task.id))];
        this.#listLoaded = true;
      }
      this.#diagnostics.record({
        operation: 'read',
        outcome: 'succeeded',
        elapsedMs: Date.now() - startedAt,
      });
    } catch (error) {
      if (current()) {
        const failure = failureKindOf(error);
        this.#listFailure = failure;
        this.#diagnostics.record({
          operation: 'read',
          outcome: 'failed',
          failure,
          elapsedMs: Date.now() - startedAt,
        });
      }
    } finally {
      if (current()) {
        this.#listController = null;
        this.#listLoading = false;
        this.#emit();
      }
    }
  };

  refresh = async (id) => {
    this.#requireActive();
    const generation = (this.#readGenerations.get(id) ?? 0) + 1;
    this.#readGenerations.set(id, generation);
    const previous = this.#readControllers.get(id);
    const controller = new AbortController();
    this.#readControllers.set(id, controller);
    const startedAt = Date.now();
    this.#loading.add(id);
    this.#readFailures.delete(id);
    const current = () => this.#active && generation === this.#readGenerations.get(id);
    previous?.abort();
    try {
      if (!current()) return;
      this.#emit();
      if (!current()) return;
      const task = await this.#api.read(id, controller.signal);
      if (!current()) return;
      this.#merge(task);
      this.#diagnostics.record({
        operation: 'refresh',
        outcome: 'succeeded',
        elapsedMs: Date.now() - startedAt,
      });
    } catch (error) {
      if (current()) {
        const failure = failureKindOf(error);
        this.#readFailures.set(id, failure);
        this.#diagnostics.record({
          operation: 'refresh',
          outcome: 'failed',
          failure,
          elapsedMs: Date.now() - startedAt,
        });
      }
    } finally {
      if (current()) {
        this.#readControllers.delete(id);
        this.#loading.delete(id);
        this.#emit();
      }
    }
  };

  complete = (id, note) => {
    try {
      this.#requireActive();
    } catch (error) {
      return Promise.reject(error);
    }
    // A second tap while the first is in flight shares its outcome and sends nothing.
    const existing = this.#inFlight.get(id);
    if (existing) return existing;
    // An earlier attempt has an unknown outcome; only that same operation may be retried.
    if (this.#operations.has(id)) return Promise.reject(new AppFailure('conflict'));
    const task = this.#confirmed.get(id);
    if (!task || task.completed || note.trim() === '') {
      return Promise.reject(new AppFailure('validation'));
    }
    this.#operations.set(id, {
      operationId: this.#newOperationId(),
      note,
      etag: task.versionToken,
      originalRevision: task.revision,
    });
    return this.#send(id);
  };

  retryCompletion = (id) => {
    try {
      this.#requireActive();
    } catch (error) {
      return Promise.reject(error);
    }
    const existing = this.#inFlight.get(id);
    if (existing) return existing;
    if (!this.#operations.has(id)) return Promise.reject(new AppFailure('validation'));
    return this.#send(id);
  };

  #send(id) {
    const operation = this.#operations.get(id);
    let resolve;
    let reject;
    const outcome = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    // Recorded before the request starts, so the request can never finish first and leave a
    // stale in-flight entry behind.
    this.#inFlight.set(id, outcome);
    ++this.#mutationGeneration;
    this.#failures.delete(id);
    this.#emit();
    void this.#settle(id, operation, resolve, reject);
    return outcome;
  }

  /** Never rejects: the outcome is delivered through `resolve` and `reject`. */
  async #settle(id, operation, resolve, reject) {
    const startedAt = Date.now();
    try {
      const task = await this.#api.complete(id, {
        note: operation.note,
        etag: operation.etag,
        operationId: operation.operationId,
        originalRevision: operation.originalRevision,
      });
      this.#requireActive();
      if (!isCompletion(task, id, operation)) throw new AppFailure('unexpected');
      this.#merge(task);
      this.#operations.delete(id);
      this.#readFailures.delete(id);
      this.#failures.delete(id);
      this.#diagnostics.record({
        operation: 'submit',
        outcome: 'succeeded',
        elapsedMs: Date.now() - startedAt,
      });
      resolve();
    } catch (error) {
      const kind = this.#active ? failureKindOf(error) : 'sessionExpired';
      if (this.#active) {
        this.#failures.set(id, kind);
        // Only an uncertain outcome keeps the operation for an identical retry.
        if (kind !== 'unavailable' && kind !== 'unexpected') this.#operations.delete(id);
        this.#diagnostics.record({
          operation: 'submit',
          outcome: 'failed',
          failure: kind,
          elapsedMs: Date.now() - startedAt,
        });
      }
      reject(new AppFailure(kind, { cause: error }));
    } finally {
      this.#inFlight.delete(id);
      ++this.#mutationGeneration;
      this.#emit();
    }
  }

  /** Idempotent. Drops all account data and stops delivering changes. */
  close = () => {
    if (this.#closed) return;
    this.#closed = true;
    this.#listController?.abort();
    this.#listController = null;
    for (const controller of this.#readControllers.values()) controller.abort();
    this.#readControllers.clear();
    this.#readGenerations.clear();
    this.#unregisterCleanup();
    this.#listeners.clear();
    this.#confirmed.clear();
    this.#operations.clear();
    this.#inFlight.clear();
    this.#readFailures.clear();
    this.#failures.clear();
    this.#loading.clear();
    this.#ids = [];
    this.#listLoading = false;
    this.#listLoaded = false;
    this.#listFailure = undefined;
    // One last version bump so no reader can be handed a cached snapshot of the old account.
    this.#version++;
    this.#listCache = null;
    this.#taskCache.clear();
  };
}
