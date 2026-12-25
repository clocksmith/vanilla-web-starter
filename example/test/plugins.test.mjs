import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SessionCoordinator } from '../../packages/core/src/index.mjs';
import { SessionTaskRepository } from '../src/features/tasks/infrastructure/sessionTaskRepository.mjs';
import { createGuestAuth } from '../src/app/composition.mjs';
import { createTemplateServices } from '../src/app/StarterRoot.mjs';
import { MemoryTaskServer } from '../src/features/tasks/infrastructure/memoryTaskServer.mjs';
import {
  createBrowserPersistence,
  createMemoryPersistence,
} from '../src/features/tasks/infrastructure/taskPersistence.mjs';
import { createHttpTaskTransport } from '../src/features/tasks/infrastructure/httpTaskTransport.mjs';
import { createDemoTaskApiHandler } from '../../tool/demo_task_api.mjs';
import { startStaticServer } from '../../tool/serve.mjs';

const identity = { accountId: 'A' };
const sampleStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
};

describe('template plugins', () => {
  it('persists account-scoped tasks and idempotency receipts across fresh server instances', async () => {
    const storage = sampleStorage();
    const first = new MemoryTaskServer({
      latencyMs: 0,
      persistence: createBrowserPersistence(storage),
    });
    const api = first.forAccount(identity);
    const task = await api.read('1');
    const operation = { note: 'Synthetic note', etag: task.versionToken, operationId: 'same-key' };
    first.simulateNextCompletion(identity, 'loseResponse');
    await assert.rejects(api.complete('1', operation), { kind: 'unavailable' });
    const reopened = new MemoryTaskServer({
      latencyMs: 0,
      persistence: createBrowserPersistence(storage),
    });
    const next = reopened.forAccount(identity);
    const result = await next.complete('1', operation);
    assert.equal(result.revision, task.revision + 1);
    assert.equal((await next.read('1')).note, operation.note);
    assert.equal((await reopened.forAccount({ accountId: 'B' }).read('1')).completed, false);
    assert.equal(
      (await reopened.forAccount({ accountId: 'A', tenantId: 'other' }).read('1')).completed,
      false,
    );
    await assert.rejects(next.complete('1', { ...operation, note: 'Different note' }), {
      kind: 'validation',
    });
    const disabled = new MemoryTaskServer({ latencyMs: 0, persistence: createMemoryPersistence() });
    assert.equal((await disabled.forAccount(identity).read('1')).completed, false);
  });

  it('does not publish a completion through a shared persistence snapshot when save fails', async () => {
    const original = {
      id: '1', title: 'Task', revision: 7, versionToken: 'v7', completed: false, note: '',
    };
    const persisted = { version: 1, tasks: [original], receipts: [] };
    let current = persisted;
    let fail = true;
    const server = new MemoryTaskServer({
      latencyMs: 0,
      persistence: {
        load: () => current,
        save: (_identity, next) => {
          if (fail) throw new Error('Write failed');
          current = next;
        },
      },
    });
    const api = server.forAccount(identity);
    const operation = { note: 'Not yet saved', etag: 'v7', operationId: 'retry' };
    await assert.rejects(api.complete('1', operation), /Write failed/);
    assert.equal(current, persisted);
    assert.deepEqual(persisted.tasks, [original]);
    assert.deepEqual(persisted.receipts, []);
    assert.equal((await api.read('1')).completed, false);
    fail = false;
    const completed = await api.complete('1', operation);
    assert.notEqual(current, persisted);
    assert.equal(persisted.tasks[0], original);
    assert.deepEqual(persisted.receipts, []);
    assert.equal(completed.completed, true);
    assert.deepEqual(await api.complete('1', operation), completed);
  });

  it('cancels a pending demo request from its supplied session scope', async () => {
    const controller = new AbortController();
    let requestSignal;
    let calls = 0;
    const transport = createHttpTaskTransport({
      demo: true,
      request: async (path, options) => {
        assert.equal(path, '/api/tasks/simulate');
        assert.equal(options.headers['X-Demo-Account'], identity.accountId);
        requestSignal = options.signal;
        calls++;
        return new Promise(() => {});
      },
    });
    const pending = transport.simulateNextCompletion(identity, 'reject', controller.signal);
    const rejected = assert.rejects(pending, { kind: 'sessionExpired' });
    controller.abort();
    await rejected;
    assert.equal(requestSignal.aborted, true);
    await assert.rejects(
      transport.simulateNextCompletion(identity, 'reject', controller.signal),
      { kind: 'sessionExpired' },
    );
    assert.equal(calls, 1);
  });

  it('refuses malformed persistent state instead of silently discarding it', async () => {
    const storage = sampleStorage();
    storage.setItem('vanilla-template:tasks:v1:' + JSON.stringify(['A', null]), '{broken');
    const server = new MemoryTaskServer({
      latencyMs: 0,
      persistence: createBrowserPersistence(storage),
    });
    await assert.rejects(server.forAccount(identity).list(), { kind: 'unexpected' });
  });

  it('uses the same revocable session boundary when authentication is disabled', async () => {
    const services = createTemplateServices({ auth: createGuestAuth });
    assert.equal(services.auth.signOut, undefined);
    services.auth.start();
    // The coordinator publishes transitions asynchronously.
    await services.coordinator.activate({ accountId: 'guest' });
    const session = services.coordinator.state.session;
    assert.equal(session.key.identity.accountId, 'guest');
    const repo = services.createTaskRepository(session);
    await repo.refreshList();
    assert.equal(repo.listSnapshot().tasks[0].task.title, 'guest: Plan the first release');
    await services.coordinator.dispose();
    assert.equal(repo.isClosed, true);
  });

  it('production HTTP does not send caller-chosen account identity and aborts session work on close', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate(identity);
    const old = coordinator.state.session;
    let requestSignal;
    let requests = 0;
    const transport = createHttpTaskTransport({
      request: async (path, options) => {
        assert.equal(path, '/api/tasks');
        assert.equal(options.credentials, 'same-origin');
        assert.equal(options.redirect, 'error');
        assert.equal(options.headers['X-Demo-Account'], undefined);
        requestSignal = options.signal;
        requests++;
        return requests === 1 ? new Response('[]', { status: 200 }) : new Promise(() => {});
      },
    });
    const api = transport.forSession(old);
    assert.deepEqual(await api.list(), []);
    const finishedSignal = requestSignal;
    const pending = api.list();
    const rejected = assert.rejects(pending, { kind: 'sessionExpired' });
    await coordinator.activate({ accountId: 'B' });
    await rejected;
    assert.equal(requestSignal.aborted, true);
    assert.equal(finishedSignal.aborted, false);
    await assert.rejects(api.list(), { kind: 'sessionExpired' });
    await coordinator.dispose();
    assert.throws(() => createHttpTaskTransport({ baseUrl: '//example.com/api' }), TypeError);
    assert.throws(() => createHttpTaskTransport({ baseUrl: '/\t/example.com/api' }), TypeError);
    for (const timeoutMs of [0, -1, Infinity, NaN, 1.5, 2_147_483_648]) {
      assert.throws(() => createHttpTaskTransport({ timeoutMs }), TypeError);
    }
  });

  it('aborts only superseded HTTP reads even when the fetch implementation ignores abort', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate(identity);
    const session = coordinator.state.session;
    const calls = [];
    const original = {
      id: '1', title: 'Task', revision: 7, versionToken: 'v7', completed: false, note: '',
    };
    const transport = createHttpTaskTransport({
      request: (path, options) => new Promise((resolve) => calls.push({ path, options, resolve })),
    });
    const repository = new SessionTaskRepository({
      session, api: transport.forSession(session), newOperationId: () => 'operation',
    });
    try {
      const oldList = repository.refreshList();
      const newList = repository.refreshList();
      await oldList;
      assert.equal(calls[0].options.signal.aborted, true);
      assert.equal(calls[1].options.signal.aborted, false);
      assert.equal(repository.listSnapshot().failure, undefined);
      calls[1].resolve(new Response(JSON.stringify([original])));
      await newList;
      const write = repository.complete('1', 'Done');
      const oldRead = repository.refresh('1');
      const newRead = repository.refresh('1');
      await oldRead;
      assert.equal(calls[2].options.method, 'POST');
      assert.equal(calls[2].options.signal.aborted, false);
      assert.equal(calls[3].options.signal.aborted, true);
      assert.equal(calls[4].options.signal.aborted, false);
      calls[4].resolve(new Response(JSON.stringify(original)));
      await newRead;
      calls[2].resolve(new Response(JSON.stringify({
        ...original, completed: true, note: 'Done', revision: 8, versionToken: 'v8',
      })));
      await write;
      assert.equal(repository.snapshot('1').task.completed, true);
      assert.equal(repository.snapshot('1').needsRetry, false);
    } finally {
      await coordinator.dispose();
    }
  });

  it('cancels simulated memory reads without changing stored task state', async () => {
    const api = new MemoryTaskServer({ latencyMs: 30 }).forAccount(identity);
    for (const read of [(signal) => api.list(signal), (signal) => api.read('1', signal)]) {
      const controller = new AbortController();
      const pending = read(controller.signal);
      controller.abort();
      await assert.rejects(pending, { kind: 'unavailable' });
    }
    assert.equal((await api.read('1')).completed, false);
  });

  it('bounds a hanging fetch or JSON body even if the injected transport ignores abort', async (t) => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate(identity);
    const session = coordinator.state.session;
    t.mock.timers.enable({ apis: ['setTimeout'] });
    try {
      for (const phase of ['headers', 'body']) {
        let signal;
        let bodyStarted = false;
        const api = createHttpTaskTransport({
          timeoutMs: 30,
          request: async (_path, options) => {
            signal = options.signal;
            if (phase === 'headers') return new Promise(() => {});
            return {
              ok: true,
              json: () => {
                bodyStarted = true;
                return new Promise(() => {});
              },
            };
          },
        }).forSession(session);
        const pending = api.list();
        const rejection = assert.rejects(pending, { kind: 'unavailable' });
        // Allow successful headers to reach the JSON reader before advancing the clock.
        await Promise.resolve();
        assert.equal(bodyStarted, phase === 'body');
        t.mock.timers.tick(30);
        await rejection;
        assert.equal(signal.aborted, true);
      }
    } finally {
      t.mock.timers.reset();
      await coordinator.dispose();
    }
  });

  it('retains exactly the original completion operation and note after an ambiguous timeout', async (t) => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate(identity);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const original = {
      id: '1',
      title: 'Task',
      revision: 7,
      versionToken: 'v7',
      completed: false,
      note: '',
    };
    const requests = [];
    let finishLate;
    const transport = createHttpTaskTransport({
      timeoutMs: 30,
      request: async (_path, options) => {
        if (options.method !== 'POST')
          return new Response(JSON.stringify(original), { status: 200 });
        requests.push({
          key: options.headers['Idempotency-Key'],
          etag: options.headers['If-Match'],
          body: options.body,
        });
        if (requests.length === 1)
          return new Promise((resolve) => {
            finishLate = resolve;
          });
        return new Response(
          JSON.stringify({
            ...original,
            revision: 8,
            versionToken: 'v8',
            completed: true,
            note: 'Preserved note',
          }),
          { status: 200 },
        );
      },
    });
    const session = coordinator.state.session;
    const repository = new SessionTaskRepository({
      session,
      api: transport.forSession(session),
      newOperationId: () => 'stable-key',
    });
    try {
      await repository.refresh('1');
      const pending = repository.complete('1', 'Preserved note');
      const rejection = assert.rejects(pending, { kind: 'unavailable' });
      t.mock.timers.tick(30);
      await rejection;
      const failed = repository.snapshot('1');
      assert.equal(failed.pending, false);
      assert.equal(failed.needsRetry, true);
      assert.equal(failed.pendingNote, 'Preserved note');
      await assert.rejects(repository.complete('1', 'changed'), { kind: 'conflict' });
      await repository.retryCompletion('1');
      assert.deepEqual(requests, [
        { key: 'stable-key', etag: 'v7', body: JSON.stringify({ note: 'Preserved note' }) },
        { key: 'stable-key', etag: 'v7', body: JSON.stringify({ note: 'Preserved note' }) },
      ]);
      // A late response from the timed-out request cannot change the settled outcome.
      finishLate(new Response(JSON.stringify(original), { status: 200 }));
      await Promise.resolve();
      assert.equal(repository.snapshot('1').task.note, 'Preserved note');
      assert.equal(repository.snapshot('1').needsRetry, false);
    } finally {
      t.mock.timers.reset();
      await coordinator.dispose();
    }
  });

  it('maps HTTP errors safely and validates successful payloads', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate(identity);
    const session = coordinator.state.session;
    const withResponse = (status, body) =>
      createHttpTaskTransport({
        request: async () => new Response(body, { status }),
      }).forSession(session);
    await assert.rejects(withResponse(401, 'private detail').list(), { kind: 'unauthenticated' });
    await assert.rejects(withResponse(503, '{}').list(), { kind: 'unavailable' });
    await assert.rejects(withResponse(200, '{"unexpected":true}').list(), { kind: 'unexpected' });
    const wrongTask = {
      id: '1',
      title: 'Task',
      revision: 8,
      versionToken: 'v8',
      completed: true,
      note: 'Wrong note',
    };
    await assert.rejects(
      withResponse(200, JSON.stringify(wrongTask)).complete('1', {
        note: 'Expected note',
        etag: 'v7',
        operationId: 'op',
      }),
      { kind: 'unexpected' },
    );
    await coordinator.dispose();
  });

  it('does not clear recovery on a 2xx acknowledgement without new revision and token', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate(identity);
    const session = coordinator.state.session;
    const original = {
      id: '1',
      title: 'Task',
      revision: 7,
      versionToken: 'v7',
      completed: false,
      note: '',
    };
    for (const invalid of [
      { ...original, revision: 8, completed: true, note: 'Draft' }, // unchanged token
      { ...original, versionToken: 'v8', completed: true, note: 'Draft' }, // unchanged revision
      { ...original, revision: 8, versionToken: 'v8', completed: true, note: 'Other' },
    ]) {
      let attempts = 0;
      const requests = [];
      const repository = new SessionTaskRepository({
        session,
        api: {
          list: async () => [original],
          read: async () => original,
          complete: async (_id, operation) => {
            requests.push(operation);
            return ++attempts === 1
              ? invalid
              : {
                  ...original,
                  revision: 8,
                  versionToken: 'v8',
                  completed: true,
                  note: 'Draft',
                };
          },
        },
        newOperationId: () => 'stable',
      });
      await repository.refresh('1');
      await assert.rejects(repository.complete('1', 'Draft'), { kind: 'unexpected' });
      assert.equal(repository.snapshot('1').pendingNote, 'Draft');
      assert.equal(repository.snapshot('1').needsRetry, true);
      await repository.retryCompletion('1');
      assert.deepEqual(requests[0], requests[1]);
      assert.equal(repository.snapshot('1').task.revision, 8);
      assert.equal(repository.snapshot('1').needsRetry, false);
      repository.close();
    }
    await coordinator.dispose();
  });

  it('cleans completed request deadlines rather than aborting later', async (t) => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate(identity);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let signal;
    try {
      const api = createHttpTaskTransport({
        timeoutMs: 30,
        request: async (_path, options) => {
          signal = options.signal;
          return new Response('[]', { status: 200 });
        },
      }).forSession(coordinator.state.session);
      await api.list();
      t.mock.timers.tick(60);
      assert.equal(signal.aborted, false);
    } finally {
      t.mock.timers.reset();
      await coordinator.dispose();
    }
  });

  it('runs the same idempotent task protocol over the included loopback HTTP API', async () => {
    const demoServer = new MemoryTaskServer({ latencyMs: 0 });
    const { server, url } = await startStaticServer('.', {
      api: createDemoTaskApiHandler({ server: demoServer }),
    });
    const coordinator = new SessionCoordinator();
    try {
      await coordinator.activate(identity);
      const transport = createHttpTaskTransport({
        baseUrl: '/demo-api/tasks',
        demo: true,
        request: (path, options) => fetch(url + path, options),
      });
      const api = transport.forSession(coordinator.state.session);
      const task = (await api.list())[0];
      const operation = {
        note: 'Over network',
        etag: task.versionToken,
        operationId: 'network-key',
      };
      await transport.simulateNextCompletion(identity, 'loseResponse');
      await assert.rejects(api.complete(task.id, operation), { kind: 'unavailable' });
      const result = await api.complete(task.id, operation);
      assert.equal(result.revision, task.revision + 1);
      assert.equal((await api.read(task.id)).note, operation.note);
      await coordinator.activate({ accountId: 'B' });
      const next = transport.forSession(coordinator.state.session);
      assert.equal((await next.read(task.id)).completed, false);
      const unauthenticated = await fetch(url + '/demo-api/tasks');
      assert.equal(unauthenticated.status, 401);
    } finally {
      await coordinator.dispose();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
