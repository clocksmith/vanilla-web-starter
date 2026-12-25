import { AppFailure } from '../../../../../packages/core/src/index.mjs';
import { completeTask } from '../domain/task.mjs';
import { accountKey, createMemoryPersistence } from './taskPersistence.mjs';

const delay = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(new AppFailure('unavailable'));
    return;
  }
  const id = setTimeout(() => {
    signal?.removeEventListener('abort', cancel);
    resolve();
  }, ms);
  const cancel = () => {
    clearTimeout(id);
    reject(new AppFailure('unavailable'));
  };
  signal?.addEventListener('abort', cancel, { once: true });
});

/** A synthetic server with an explicit account-scoped persistence plugin. */
export class MemoryTaskServer {
  latencyMs;
  completionRequests = 0;
  #persistence;
  #nextCompletion = new Map();

  constructor({ latencyMs = 300, persistence = createMemoryPersistence() } = {}) {
    this.latencyMs = latencyMs;
    this.#persistence = persistence;
  }

  /** Arms one failure for the next completion by this account only. */
  simulateNextCompletion(identity, behavior) {
    this.#nextCompletion.set(accountKey(identity), behavior);
  }

  forAccount = (identity) => {
    const account = accountKey(identity);
    return {
      list: async (signal) => {
        const snapshot = this.#state(identity).tasks;
        await delay(this.latencyMs, signal);
        return snapshot;
      },
      read: async (id, signal) => {
        const task = this.#state(identity).tasks.find((task) => task.id === id);
        await delay(this.latencyMs, signal);
        if (!task) throw new AppFailure('validation');
        return task;
      },
      complete: async (id, { note, etag, operationId }) => {
        this.completionRequests++;
        const useReceipt = (receipt) => {
          if (receipt.id !== id || receipt.note !== note || receipt.etag !== etag) {
            throw new AppFailure('validation');
          }
          return receipt.task;
        };
        const previous = this.#state(identity).receipts.find(
          (receipt) => receipt.operationId === operationId,
        );
        if (previous) {
          await delay(this.latencyMs);
          return useReceipt(previous);
        }
        const behavior = this.#nextCompletion.get(account) ?? 'succeed';
        this.#nextCompletion.delete(account);
        await delay(this.latencyMs);
        const state = this.#state(identity);
        // A concurrent identical operation may have committed during the wait.
        const cached = state.receipts.find((receipt) => receipt.operationId === operationId);
        if (cached) return useReceipt(cached);
        if (behavior === 'reject') throw new AppFailure('validation');
        const index = state.tasks.findIndex((task) => task.id === id);
        const task = state.tasks[index];
        if (!task) throw new AppFailure('validation');
        if (task.versionToken !== etag) throw new AppFailure('conflict');
        if (task.completed || note.trim() === '') throw new AppFailure('validation');
        const result = completeTask(task, note, {
          revision: task.revision + 1,
          versionToken: `"task-${id}-${task.revision + 1}"`,
        });
        // The persistence plugin owns the loaded snapshot. Publish a replacement only on save.
        const tasks = state.tasks.slice();
        tasks[index] = result;
        this.#persistence.save(identity, {
          ...state,
          tasks,
          receipts: [...state.receipts, { operationId, id, note, etag, task: result }],
        });
        // The write happened; only its reply is lost.
        if (behavior === 'loseResponse') throw new AppFailure('unavailable');
        return result;
      },
    };
  };

  #state(identity) {
    const saved = this.#persistence.load(identity);
    if (saved) return saved;
    const seed = (id, title, revision) => ({
      id,
      title: `${identity.accountId}: ${title}`,
      revision,
      versionToken: `"task-${id}-${revision}"`,
      completed: false,
      note: '',
    });
    return {
      version: 1,
      tasks: [seed('1', 'Plan the first release', 7), seed('2', 'Review the checklist', 1)],
      receipts: [],
    };
  }
}
