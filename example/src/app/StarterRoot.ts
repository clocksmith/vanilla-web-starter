import { SessionCoordinator } from '@vanilla-web-starter/core';
import type { Scope } from '@vanilla-web-starter/dom';
import { MemoryTaskServer } from '../features/tasks/infrastructure/memoryTaskServer';
import { SessionTaskRepository } from '../features/tasks/infrastructure/sessionTaskRepository';
import { createStarterApp } from './App';
import { createOperationId, type AppServices } from './composition';

/**
 * The demo's services: a fresh coordinator and an in-memory server. This is the only place that
 * names the concrete repository and its adapter; swap it for real adapters in a real app.
 */
export function createDemoServices(options: { latencyMs?: number } = {}): AppServices {
  const memoryServer = new MemoryTaskServer(options);
  return {
    coordinator: new SessionCoordinator(),
    memoryServer,
    createTaskRepository: (session) =>
      new SessionTaskRepository({
        session,
        api: memoryServer.forAccount(session.key.identity),
        newOperationId: createOperationId,
      }),
  };
}

/** Owns the external coordinator, including its asynchronous shutdown on scope disposal. */
export function createStarterRoot(
  scope: Scope,
  options: { readonly createServices?: () => AppServices } = {},
): HTMLDivElement {
  const services = (options.createServices ?? createDemoServices)();
  scope.onCleanup(() => {
    void services.coordinator.dispose().catch(() => {});
  });
  return createStarterApp(scope, services);
}
