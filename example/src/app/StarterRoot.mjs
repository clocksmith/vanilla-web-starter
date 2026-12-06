import { SessionCoordinator } from '../../../packages/core/src/index.mjs';

import { MemoryTaskServer } from '../features/tasks/infrastructure/memoryTaskServer.mjs';
import { SessionTaskRepository } from '../features/tasks/infrastructure/sessionTaskRepository.mjs';
import { createStarterApp } from './App.mjs';
import { createOperationId } from './composition.mjs';

/**
 * The demo's services: a fresh coordinator and an in-memory server. Swap this composition root for
 * real adapters (and omit `memoryServer` and failure-simulation controls) in a real app.
 */
export function createDemoServices(options                         = {}) {
  const memoryServer = new MemoryTaskServer(options);
  const coordinator = new SessionCoordinator();
  return {
    coordinator,
    memoryServer,
    createTaskRepository: (session) =>
      new SessionTaskRepository({
        session,
        api: memoryServer.forAccount(session.key.identity),
        newOperationId: createOperationId,
        diagnostics: coordinator.diagnostics,
      }),
  };
}

/** Owns the external coordinator, including its asynchronous shutdown on scope disposal. */
export function createStarterRoot(
  scope,
  options                                                  = {},
) {
  const services = (options.createServices ?? createDemoServices)();
  scope.onCleanup(() => {
    void services.coordinator.dispose().catch(() => {});
  });
  return createStarterApp(scope, services);
}
