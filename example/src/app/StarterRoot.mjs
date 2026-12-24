import { SessionCoordinator } from '../../../packages/core/src/index.mjs';
import { MemoryTaskServer } from '../features/tasks/infrastructure/memoryTaskServer.mjs';
import { SessionTaskRepository } from '../features/tasks/infrastructure/sessionTaskRepository.mjs';
import { createStarterApp } from './App.mjs';
import { createDemoAuth, createOperationId } from './composition.mjs';

/**
 * Single composition point for all four plugins.
 * Auth owns identity selection, persistence owns account records, transport owns requests,
 * and recovery owns session-scoped reconciliation and cleanup.
 */
export function createTemplateServices({
  auth = createDemoAuth,
  persistence,
  transport = new MemoryTaskServer({ persistence }),
  recovery = (options) => new SessionTaskRepository(options),
} = {}) {
  const coordinator = new SessionCoordinator();
  const identity = auth(coordinator);
  return {
    coordinator,
    auth: identity,
    simulateNextCompletion: transport.simulateNextCompletion?.bind(transport),
    createTaskRepository: (session) =>
      recovery({
        session,
        api: transport.forSession
          ? transport.forSession(session)
          : transport.forAccount(session.key.identity),
        newOperationId: createOperationId,
        diagnostics: coordinator.diagnostics,
      }),
  };
}

/** Deterministic, disposable reference adapters for tests. */
export function createDemoServices(options = {}) {
  const memoryServer = new MemoryTaskServer(options);
  return { ...createTemplateServices({ transport: memoryServer }), memoryServer };
}

/** Owns the coordinator and starts the selected identity plugin once. */
export function createStarterRoot(scope, { createServices = createDemoServices } = {}) {
  const services = createServices();
  scope.onCleanup(() => {
    void services.coordinator.dispose().catch(() => {});
  });
  const element = createStarterApp(scope, services);
  services.auth?.start?.();
  return element;
}
