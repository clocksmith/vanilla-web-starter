import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SessionCoordinator } from '../../packages/core/src/index.mjs';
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
    const transport = createHttpTaskTransport({
      request: async (path, options) => {
        assert.equal(path, '/api/tasks');
        assert.equal(options.credentials, 'same-origin');
        assert.equal(options.redirect, 'error');
        assert.equal(options.headers['X-Demo-Account'], undefined);
        requestSignal = options.signal;
        return new Response('[]', { status: 200 });
      },
    });
    const api = transport.forSession(old);
    assert.deepEqual(await api.list(), []);
    await coordinator.activate({ accountId: 'B' });
    assert.equal(requestSignal.aborted, true);
    await assert.rejects(api.list(), { kind: 'sessionExpired' });
    await coordinator.dispose();
    assert.throws(() => createHttpTaskTransport({ baseUrl: '//example.com/api' }), TypeError);
    assert.throws(() => createHttpTaskTransport({ baseUrl: '/\t/example.com/api' }), TypeError);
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
