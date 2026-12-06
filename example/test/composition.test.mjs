import { SessionCoordinator } from '../../packages/core/src/index.mjs';
import { el } from '../../packages/dom/src/index.mjs';
import { cleanup, render } from '../../packages/dom/src/testing.mjs';
import { afterEach, describe, expect, it, screen, waitFor } from '../../tool/browser_test_lib.mjs';
import { openSessionRepository } from '../src/app/composition.mjs';
import { createSessionGate } from '../src/app/SessionGate.mjs';
import { createDemoServices, createStarterRoot } from '../src/app/StarterRoot.mjs';

import { MemoryTaskServer } from '../src/features/tasks/infrastructure/memoryTaskServer.mjs';
import { SessionTaskRepository } from '../src/features/tasks/infrastructure/sessionTaskRepository.mjs';
import { Strings } from '../src/l10n/strings.mjs';

afterEach(cleanup);

describe('composition', () => {
  it('creates one repository per session and closes the previous one on switch and sign-out', async () => {
    const coordinator = new SessionCoordinator();
    const server = new MemoryTaskServer({ latencyMs: 0 });
    const created                          = [];
    const services              = {
      coordinator,
      createTaskRepository: (session) => {
        const repository = new SessionTaskRepository({
          session,
          api: server.forAccount(session.key.identity),
          newOperationId: () => 'operation',
        });
        created.push(repository);
        return repository;
      },
    };
    let provided                        = null;
    const open = () => created.filter((repository) => !repository.isClosed);

    render((scope) => {
      const gate = createSessionGate(scope, coordinator.state, {
        signedOut: () => el('p', null, 'signed out'),
        transitioning: () => el('p', null, 'switching'),
        failure: () => el('p', null, 'failed'),
        ready: (session, sessionScope) => {
          provided = openSessionRepository(sessionScope, services, session);
          return el('p', null, provided ? 'repository ready' : 'no repository');
        },
      });
      scope.subscribe(
        (fn) => coordinator.subscribe(fn),
        () => gate.update(coordinator.state),
      );
      return gate.element;
    });

    expect(screen.getByText('signed out')).toBeTruthy();

    await coordinator.activate({ accountId: 'A' });
    expect(screen.getByText('repository ready')).toBeTruthy();
    expect(created.length).toBe(1);
    expect(open()).toEqual([provided]);
    const forA = provided;

    await coordinator.activate({ accountId: 'B' });
    expect(screen.getByText('repository ready')).toBeTruthy();
    expect(created.length).toBe(2);
    expect(open()).toEqual([provided]);
    expect(provided).not.toBe(forA);

    await coordinator.signOut();
    expect(screen.getByText('signed out')).toBeTruthy();
    expect(open()).toEqual([]);
    await coordinator.dispose();
  });

  it('boots cleanly and disposes its coordinator on unmount', async () => {
    const created                = [];
    const createServices = () => {
      const services = createDemoServices({ latencyMs: 0 });
      created.push(services);
      return services;
    };
    const { unmount } = render((scope) => createStarterRoot(scope, { createServices }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: Strings.accountA })).toBeTruthy(),
    );
    expect(created.map((services) => services.coordinator.state.status)).toEqual(['signedOut']);
    await created[0] .coordinator.activate({ accountId: 'A' });
    const session = created[0] .coordinator.state.session ;
    unmount();
    await waitFor(() => expect(session.isActive).toBe(false));
    expect(created[0] .coordinator.state.status).toBe('closed');
  });
});
