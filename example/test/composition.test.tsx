// @vitest-environment jsdom
import { SessionCoordinator } from '@vanilla-web-starter/core';
import { getQueriesForElement, screen, waitFor } from '@testing-library/dom';
import { StrictMode, useContext, type Child } from '@vanilla-web-starter/dom';
import { act, cleanup, renderRoot } from '@vanilla-web-starter/dom/testing';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ServicesProvider,
  SessionScope,
  useSessionState,
  type AppServices,
} from '../src/app/composition';
import { SessionGate } from '../src/app/SessionGate';
import { createDemoServices, StarterRoot } from '../src/app/StarterRoot';
import type { TaskRepository } from '../src/features/tasks/domain/task';
import { MemoryTaskServer } from '../src/features/tasks/infrastructure/memoryTaskServer';
import { SessionTaskRepository } from '../src/features/tasks/infrastructure/sessionTaskRepository';
import { TaskRepositoryContext } from '../src/features/tasks/presentation/taskContext';
import { Strings } from '../src/l10n/strings';

const render = (ui: Child) => {
  const mounted = renderRoot(ui);
  return { ...mounted, ...getQueriesForElement(mounted.container) };
};

afterEach(cleanup);

describe('composition', () => {
  it('creates one repository per session and closes the previous one on switch and sign-out', async () => {
    const coordinator = new SessionCoordinator();
    const server = new MemoryTaskServer({ latencyMs: 0 });
    const created: SessionTaskRepository[] = [];
    const services: AppServices = {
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
    let provided: TaskRepository | null = null;
    function Probe() {
      provided = useContext(TaskRepositoryContext);
      return <p>{provided ? 'repository ready' : 'no repository'}</p>;
    }
    const open = () => created.filter((repository) => !repository.isClosed);
    function Harness() {
      const state = useSessionState();
      return (
        <SessionGate
          state={state}
          signedOut={() => <p>signed out</p>}
          transitioning={() => <p>switching</p>}
          failure={() => <p>failed</p>}
          ready={(session) => (
            <SessionScope session={session}>
              <Probe />
            </SessionScope>
          )}
        />
      );
    }
    render(
      <StrictMode>
        <ServicesProvider services={services}>
          <Harness />
        </ServicesProvider>
      </StrictMode>,
    );
    expect(screen.getByText('signed out')).toBeTruthy();

    await act(() => coordinator.activate({ accountId: 'A' }));
    await screen.findByText('repository ready');
    expect(created.length).toBe(1);
    expect(open()).toEqual([provided]);
    const forA = provided;

    await act(() => coordinator.activate({ accountId: 'B' }));
    await screen.findByText('repository ready');
    expect(created.length).toBe(2);
    expect(open()).toEqual([provided]);
    expect(provided).not.toBe(forA);

    await act(() => coordinator.signOut());
    expect(screen.getByText('signed out')).toBeTruthy();
    expect(open()).toEqual([]);
    await coordinator.dispose();
  });

  it('refuses to run without services', () => {
    function Orphan() {
      useSessionState();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow('AppServices');
  });

  it('boots cleanly and disposes its coordinator on unmount', async () => {
    const created: AppServices[] = [];
    const createServices = () => {
      const services = createDemoServices({ latencyMs: 0 });
      created.push(services);
      return services;
    };
    const { unmount } = render(
      <StrictMode>
        <StarterRoot createServices={createServices} />
      </StrictMode>,
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: Strings.accountA })).toBeTruthy(),
    );
    expect(created.map((services) => services.coordinator.state.status)).toEqual(['signedOut']);
    await act(() => created[0]!.coordinator.activate({ accountId: 'A' }));
    const session = created[0]!.coordinator.state.session!;
    unmount();
    expect(screen.queryByRole('button', { name: Strings.accountA })).toBeNull();
    expect(created[0]!.coordinator.state.status).toBe('closed');
    expect(session.isActive).toBe(false);
  });
});
