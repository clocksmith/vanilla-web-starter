import { AppFailure, SessionCoordinator } from '../../packages/core/src/index.mjs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../../tool/browser_test_lib.mjs';

import { MemoryTaskServer } from '../src/features/tasks/infrastructure/memoryTaskServer.mjs';
import { SessionTaskRepository } from '../src/features/tasks/infrastructure/sessionTaskRepository.mjs';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const task = (overrides = {}) => ({
  id: '1',
  title: 'Task',
  revision: 7,
  versionToken: 'opaque-token-from-server',
  completed: false,
  note: '',
  ...overrides,
});

/** Runs `body` with unhandled rejections collected here instead of failing the test runner. */
async function collectUnhandled(body) {
  const runner = process.listeners('unhandledRejection');
  const messages = [];
  process.removeAllListeners('unhandledRejection');
  process.on('unhandledRejection', (error) => messages.push(error.message));
  try {
    await body();
    await tick();
    return messages;
  } finally {
    process.removeAllListeners('unhandledRejection');
    for (const listener of runner) process.on('unhandledRejection', listener);
  }
}

/** An API whose list and write responses the test releases by hand. */
class ControlledApi {
  listResponse = deferred();
  writeResponse = deferred();
  writes = 0;
  etags = [];
  list = () => this.listResponse.promise;
  read = async (id) => task({ id });
  complete = (_id, request) => {
    this.writes++;
    this.etags.push(request.etag);
    return this.writeResponse.promise;
  };
}

describe('SessionTaskRepository', () => {
  let coordinator;
  let operation = 0;
  const A = { accountId: 'A' };

  beforeEach(async () => {
    coordinator = new SessionCoordinator();
    await coordinator.activate(A);
  });
  afterEach(() => coordinator.dispose());

  const repository = (api) =>
    new SessionTaskRepository({
      session: coordinator.state.session,
      api,
      newOperationId: () => `operation-${operation++}`,
    });

  it('does not let a late list regress a write, and duplicate taps share one operation', async () => {
    const api = new ControlledApi();
    const repo = repository(api);
    await repo.refresh('1');
    const refresh = repo.refreshList();
    const first = repo.complete('1', 'Original note');
    const second = repo.complete('1', 'A duplicate note');
    expect(second).toBe(first);
    expect(api.writes).toBe(1);
    // The server's precondition token is sent back unchanged.
    expect(api.etags).toEqual(['opaque-token-from-server']);
    api.writeResponse.resolve(
      task({ revision: 8, versionToken: 'new-token', completed: true, note: 'Original note' }),
    );
    await first;
    // The list response was requested before the write and arrives after it.
    api.listResponse.resolve([task()]);
    await refresh;
    const detail = repo.snapshot('1');
    expect(detail.task.revision).toBe(8);
    expect(detail.task.completed).toBe(true);
    expect(detail.task.note).toBe('Original note');
  });

  it('aborts superseded same-session reads, leaves other ids and writes alone, and guards noncooperative plugins', async () => {
    const lists = [];
    const reads = [];
    const writeResponse = deferred();
    const repo = repository({
      list: (signal) => {
        const pending = { ...deferred(), signal };
        lists.push(pending);
        return pending.promise;
      },
      read: (id, signal) => {
        const pending = { ...deferred(), id, signal };
        reads.push(pending);
        return pending.promise;
      },
      complete: () => writeResponse.promise,
    });

    const oldList = repo.refreshList();
    const newList = repo.refreshList();
    expect(lists[0].signal.aborted).toBe(true);
    expect(lists[1].signal.aborted).toBe(false);
    lists[0].resolve([task({ revision: 99 })]);
    await oldList;
    expect(repo.listSnapshot().loading).toBe(true);
    expect(repo.listSnapshot().tasks).toEqual([]);
    lists[1].resolve([task()]);
    await newList;
    expect(repo.snapshot('1').task.revision).toBe(7);

    const oldRead = repo.refresh('1');
    const otherRead = repo.refresh('2');
    const newRead = repo.refresh('1');
    expect(reads[0].signal.aborted).toBe(true);
    expect(reads[1].signal.aborted).toBe(false);
    expect(reads[2].signal.aborted).toBe(false);
    reads[0].resolve(task({ revision: 99 }));
    await oldRead;
    expect(repo.snapshot('1').loading).toBe(true);
    const writing = repo.complete('1', 'Still writes');
    reads[2].resolve(task({ revision: 7 }));
    await newRead;
    expect(repo.snapshot('1').pending).toBe(true);
    writeResponse.resolve(task({ revision: 8, versionToken: 'new-token', completed: true, note: 'Still writes' }));
    await writing;
    expect(repo.snapshot('1').task.revision).toBe(8);
    repo.close();
    expect(reads[1].signal.aborted).toBe(true);
    reads[1].resolve(task({ id: '2' }));
    await otherRead;
    expect(repo.snapshot('2').task).toBeUndefined();
  });

  it('shares optimistic state between list and detail and rolls back a rejection', async () => {
    const server = new MemoryTaskServer({ latencyMs: 5 });
    const repo = repository(server.forAccount(A));
    await repo.refreshList();
    const lists = [];
    const details = [];
    const stopList = repo.watchList(() => lists.push(repo.listSnapshot()));
    const stopDetail = repo.watch('1', () => details.push(repo.snapshot('1')));
    server.simulateNextCompletion(A, 'reject');
    await expect(repo.complete('1', 'Draft')).rejects.toBeInstanceOf(AppFailure);
    await tick();
    expect(lists.some((list) => list.tasks[0].pending && list.tasks[0].task.completed)).toBe(true);
    expect(details.some((detail) => detail.pending && detail.task.completed)).toBe(true);
    expect(details.at(-1).task.completed).toBe(false);
    expect(lists.at(-1).tasks[0].task.completed).toBe(false);
    expect(details.at(-1).needsRetry).toBe(false);
    expect(details.at(-1).failure).toBe('validation');
    stopList();
    stopDetail();
  });

  it('retries a lost response with the original key, payload and precondition', async () => {
    const server = new MemoryTaskServer({ latencyMs: 0 });
    const repo = repository(server.forAccount(A));
    await repo.refresh('1');
    server.simulateNextCompletion(A, 'loseResponse');
    await expect(repo.complete('1', 'Original')).rejects.toMatchObject({ kind: 'unavailable' });
    expect(repo.snapshot('1').needsRetry).toBe(true);
    // A different note cannot be sent while the first outcome is unknown.
    await expect(repo.complete('1', 'Changed')).rejects.toMatchObject({ kind: 'conflict' });
    await repo.retryCompletion('1');
    const settled = repo.snapshot('1');
    expect(settled.task.note).toBe('Original');
    expect(settled.task.revision).toBe(8);
    expect(settled.needsRetry).toBe(false);
    expect(server.completionRequests).toBe(2);
  });

  it('stops delivering on an account switch and rejects the late write', async () => {
    const api = new ControlledApi();
    const repo = repository(api);
    await repo.refresh('1');
    let changes = 0;
    const stop = repo.watch('1', () => changes++);
    expect(repo.subscriberCount).toBe(1);
    const writing = repo.complete('1', 'Private note');
    const rejection = expect(writing).rejects.toMatchObject({ kind: 'sessionExpired' });
    await coordinator.activate({ accountId: 'B' });
    expect(repo.isClosed).toBe(true);
    expect(repo.subscriberCount).toBe(0);
    const count = changes;
    api.writeResponse.resolve(task({ revision: 8, versionToken: 'new-token', completed: true }));
    await rejection;
    await tick();
    expect(changes).toBe(count);
    // Nothing of the old account is readable afterwards.
    expect(repo.snapshot('1').task).toBeUndefined();
    expect(repo.listSnapshot().tasks).toEqual([]);
    await expect(repo.refreshList()).rejects.toMatchObject({ kind: 'sessionExpired' });
    // Watching a closed repository is a no-op.
    repo.watch('1', () => changes++)();
    expect(repo.subscriberCount).toBe(0);
    stop();
  });

  it('keeps its authority across unsubscribing and resubscribing', async () => {
    const repo = repository(new MemoryTaskServer({ latencyMs: 0 }).forAccount(A));
    await repo.refresh('1');
    const stop = repo.watch('1', () => {});
    expect(repo.subscriberCount).toBe(1);
    stop();
    expect(repo.subscriberCount).toBe(0);
    await repo.complete('1', 'Done');
    expect(repo.snapshot('1').task.revision).toBe(8);
  });

  it('returns the same snapshot object until the state changes', async () => {
    const repo = repository(new MemoryTaskServer({ latencyMs: 0 }).forAccount(A));
    await repo.refreshList();
    const list = repo.listSnapshot();
    const detail = repo.snapshot('1');
    expect(repo.listSnapshot()).toBe(list);
    expect(repo.snapshot('1')).toBe(detail);
    expect(list.tasks[0]).toBe(detail);
    await repo.complete('1', 'Done');
    expect(repo.listSnapshot()).not.toBe(list);
    expect(repo.snapshot('1')).not.toBe(detail);
  });

  it('rejects invalid completions without sending anything', async () => {
    const server = new MemoryTaskServer({ latencyMs: 0 });
    const repo = repository(server.forAccount(A));
    await expect(repo.complete('1', 'Not loaded yet')).rejects.toMatchObject({
      kind: 'validation',
    });
    await repo.refresh('1');
    await expect(repo.complete('1', '   ')).rejects.toMatchObject({ kind: 'validation' });
    await expect(repo.retryCompletion('1')).rejects.toMatchObject({ kind: 'validation' });
    expect(server.completionRequests).toBe(0);
  });

  it('does not tell a watcher that an earlier one removed in the same change', async () => {
    const repo = repository(new ControlledApi());
    await repo.refresh('1');
    let calls = 0;
    let stop = () => {};
    repo.watch('1', () => stop());
    stop = repo.watch('1', () => {
      calls += 1;
    });
    calls = 0;
    await repo.refresh('1');
    expect(calls).toBe(0);
  });

  it('sends the completion and tells every watcher when one watcher throws', async () => {
    const api = new ControlledApi();
    const repo = repository(api);
    await repo.refresh('1');
    const reported = await collectUnhandled(async () => {
      let failing = true;
      const seen = [];
      repo.watch('1', () => {
        if (failing) throw new Error('view failed');
      });
      repo.watch('1', () => seen.push(repo.snapshot('1').pending));
      const completion = repo.complete('1', 'Note');
      failing = false;
      expect(api.writes).toBe(1);
      expect(seen).toEqual([true]);
      api.writeResponse.resolve(
        task({ revision: 8, versionToken: 'new-token', completed: true, note: 'Note' }),
      );
      await completion;
      await tick();
      expect(repo.snapshot('1').pending).toBe(false);
      expect(repo.snapshot('1').task.completed).toBe(true);
    });
    expect(reported).toEqual(['view failed']);
  });

  it('does not record a read failure when only a watcher throws', async () => {
    const repo = repository(new ControlledApi());
    const reported = await collectUnhandled(async () => {
      repo.watch('1', () => {
        throw new Error('view failed');
      });
      await tick();
      expect(repo.snapshot('1').readFailure).toBe(undefined);
      expect(repo.snapshot('1').loading).toBe(false);
      expect(repo.snapshot('1').task.id).toBe('1');
    });
    expect(reported).toEqual(['view failed', 'view failed']);
  });
});

describe('MemoryTaskServer', () => {
  it('isolates failure injection and idempotency by account', async () => {
    const server = new MemoryTaskServer({ latencyMs: 0 });
    const a = { accountId: 'A' };
    const b = { accountId: 'B' };
    server.simulateNextCompletion(a, 'reject');
    const apiB = server.forAccount(b);
    const beforeB = await apiB.read('1');
    const completedB = await apiB.complete('1', {
      note: 'B only',
      etag: beforeB.versionToken,
      operationId: 'same-operation',
    });
    expect(completedB.note).toBe('B only');
    const apiA = server.forAccount(a);
    const beforeA = await apiA.read('1');
    // A's armed rejection is still waiting, and B's stored result is not replayed to A.
    await expect(
      apiA.complete('1', {
        note: 'A only',
        etag: beforeA.versionToken,
        operationId: 'same-operation',
      }),
    ).rejects.toMatchObject({ kind: 'validation' });
    const completedA = await apiA.complete('1', {
      note: 'A only',
      etag: beforeA.versionToken,
      operationId: 'same-operation',
    });
    expect(completedA.note).toBe('A only');
    expect(completedA.title.startsWith('A:')).toBe(true);
    // Replaying an operation id with a different payload is refused.
    await expect(
      apiA.complete('1', {
        note: 'Different',
        etag: beforeA.versionToken,
        operationId: 'same-operation',
      }),
    ).rejects.toMatchObject({ kind: 'validation' });
    // A stale precondition is a conflict.
    await expect(
      apiA.complete('2', { note: 'Stale', etag: '"old"', operationId: 'another-operation' }),
    ).rejects.toMatchObject({ kind: 'conflict' });
  });
});

describe('SessionTaskRepository edge cases', () => {
  it('resolves needsRetry on refresh, clears inFlight on close, and handles initial refreshList race', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate({ accountId: 'A' });
    const server = new MemoryTaskServer({ latencyMs: 0 });
    const repo = new SessionTaskRepository({
      session: coordinator.state.session,
      api: server.forAccount({ accountId: 'A' }),
      newOperationId: () => 'op-lost',
      diagnostics: coordinator.diagnostics,
    });
    await repo.refreshList();
    server.simulateNextCompletion({ accountId: 'A' }, 'loseResponse');
    await expect(repo.complete('1', 'Stored note')).rejects.toMatchObject({ kind: 'unavailable' });

    expect(repo.snapshot('1').needsRetry).toBe(true);
    expect(repo.snapshot('1').pendingNote).toBe('Stored note');
    await repo.refresh('1');
    expect(repo.snapshot('1').task?.completed).toBe(true);
    expect(repo.snapshot('1').needsRetry).toBe(false);
    expect(repo.snapshot('1').pendingNote).toBeUndefined();

    // Concurrent initial refreshList + write should still mark list loaded.
    const api = new ControlledApi();
    const raceRepo = new SessionTaskRepository({
      session: coordinator.state.session,
      api,
      newOperationId: () => 'op-race',
    });
    const listPromise = raceRepo.refreshList();
    await raceRepo.refresh('1');
    const writePromise = raceRepo.complete('1', 'First');
    api.writeResponse.resolve(
      task({ revision: 8, versionToken: 'v8', completed: true, note: 'First' }),
    );
    await writePromise;
    api.listResponse.resolve([task(), task({ id: '2', title: 'Second', revision: 1 })]);
    await listPromise;
    expect(raceRepo.listSnapshot().loaded).toBe(true);
    expect(raceRepo.listSnapshot().tasks.map((item) => item.task?.id)).toEqual(['1', '2']);

    // Closing clears any in-flight completion state immediately.
    const lateApi = new ControlledApi();
    const closingRepo = new SessionTaskRepository({
      session: coordinator.state.session,
      api: lateApi,
      newOperationId: () => 'op-close',
    });
    await closingRepo.refresh('1');
    const pendingWrite = closingRepo.complete('1', 'In flight');
    expect(closingRepo.snapshot('1').pending).toBe(true);
    closingRepo.close();
    expect(closingRepo.snapshot('1').pending).toBe(false);
    lateApi.writeResponse.resolve(task({ revision: 9, completed: true }));
    await expect(pendingWrite).rejects.toMatchObject({ kind: 'sessionExpired' });

    // Refresh observing someone else's completion clears needsRetry and records conflict.
    let loseNext = true;
    let externalTask = null;
    const baseApi = server.forAccount({ accountId: 'A' });
    const conflictRepo = new SessionTaskRepository({
      session: coordinator.state.session,
      api: {
        list: baseApi.list,
        read: async (id) => externalTask ?? baseApi.read(id),
        complete: async (id, req) => {
          if (loseNext) {
            loseNext = false;
            throw new AppFailure('unavailable');
          }
          return baseApi.complete(id, req);
        },
      },
      newOperationId: () => 'op-external-conflict',
    });
    await conflictRepo.refresh('2');
    await expect(conflictRepo.complete('2', 'My note')).rejects.toMatchObject({
      kind: 'unavailable',
    });
    expect(conflictRepo.snapshot('2').needsRetry).toBe(true);
    externalTask = task({
      id: '2',
      revision: 9,
      versionToken: 'v9',
      completed: true,
      note: 'Completed by someone else',
    });
    await conflictRepo.refresh('2');
    expect(conflictRepo.snapshot('2').needsRetry).toBe(false);
    expect(conflictRepo.snapshot('2').failure).toBe('conflict');

    await coordinator.dispose();
  });
});
