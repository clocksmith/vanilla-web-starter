import { SessionCoordinator } from '@vanilla-web-starter/core';
import { component } from '@vanilla-web-starter/dom';
import { MemoryTaskServer } from '../features/tasks/infrastructure/memoryTaskServer';
import { SessionTaskRepository } from '../features/tasks/infrastructure/sessionTaskRepository';
import { StarterApp } from './App';
import { createOperationId, ServicesProvider, type AppServices } from './composition';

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

/** Owns the external coordinator, including its asynchronous shutdown on unmount. */
export const StarterRoot = component<{ readonly createServices?: () => AppServices }>((ctx) => {
  let services: AppServices | null = null;
  ctx.onCleanup(() => {
    const active = services;
    services = null;
    if (active) void active.coordinator.dispose().catch(() => {});
  });
  return ({ createServices = createDemoServices }) => {
    if (!services) services = createServices();
    return (
      <ServicesProvider services={services}>
        <StarterApp />
      </ServicesProvider>
    );
  };
});
