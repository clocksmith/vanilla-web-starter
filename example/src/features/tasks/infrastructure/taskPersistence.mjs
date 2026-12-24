import { AppFailure } from '../../../../../packages/core/src/index.mjs';
import { isTask } from '../domain/task.mjs';

export const accountKey = (identity) =>
  JSON.stringify([identity.accountId, identity.tenantId ?? null]);

/** A disposable, private test store. No data is written outside this instance. */
export function createMemoryPersistence() {
  const accounts = new Map();
  return {
    load: (identity) => structuredClone(accounts.get(accountKey(identity)) ?? null),
    save: (identity, snapshot) => accounts.set(accountKey(identity), structuredClone(snapshot)),
  };
}

function validSnapshot(value) {
  return (
    value?.version === 1 &&
    Array.isArray(value.tasks) &&
    value.tasks.every(isTask) &&
    new Set(value.tasks.map((task) => task.id)).size === value.tasks.length &&
    Array.isArray(value.receipts) &&
    new Set(value.receipts.map((receipt) => receipt?.operationId)).size === value.receipts.length &&
    value.receipts.every(
      (receipt) =>
        receipt &&
        typeof receipt.operationId === 'string' &&
        typeof receipt.id === 'string' &&
        typeof receipt.note === 'string' &&
        typeof receipt.etag === 'string' &&
        isTask(receipt.task) &&
        receipt.task.id === receipt.id &&
        receipt.task.completed &&
        receipt.task.note === receipt.note,
    )
  );
}

/**
 * Development-only browser persistence of synthetic task data, never credentials.
 * One account record commits tasks and idempotency receipts together. Corruption fails closed.
 * The same browser origin is NOT a security boundary or a concurrent-write database.
 */
export function createBrowserPersistence(storage, { prefix = 'vanilla-template:tasks:v1:' } = {}) {
  const key = (identity) => prefix + accountKey(identity);
  return {
    load(identity) {
      try {
        const raw = storage.getItem(key(identity));
        if (raw === null) return null;
        const value = JSON.parse(raw);
        if (!validSnapshot(value)) throw new Error('Invalid task snapshot');
        return value;
      } catch (cause) {
        throw new AppFailure('unexpected', { cause });
      }
    },
    save(identity, snapshot) {
      if (!validSnapshot(snapshot)) throw new AppFailure('validation');
      try {
        storage.setItem(key(identity), JSON.stringify(snapshot));
      } catch (cause) {
        throw new AppFailure('unavailable', { cause });
      }
    },
  };
}
