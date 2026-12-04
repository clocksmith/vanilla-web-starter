import { SessionCoordinator, type SessionHandle } from '@vanilla-web-starter/core';
import type { Scope } from '@vanilla-web-starter/dom';
import type { TaskRepository } from '../features/tasks/domain/task';
import type { MemoryTaskServer } from '../features/tasks/infrastructure/memoryTaskServer';

/** A repository whose lifetime composition owns. */
export type SessionRepository = TaskRepository & { close(): void };

/** Everything the app needs from outside the DOM layer. Tests supply their own. */
export type AppServices = {
  readonly coordinator: SessionCoordinator;
  /** Builds the concrete repository for one session. Called once per activation of that session. */
  readonly createTaskRepository: (session: SessionHandle) => SessionRepository;
  /** Present only in the demo, where failures can be simulated. */
  readonly memoryServer?: MemoryTaskServer;
};

export type SessionCommands = {
  readonly activate: (accountId: string) => void;
  readonly signOut: () => void;
};

/** Commands for changing account. Failures surface through the session state, not as throws. */
export function createSessionCommands(coordinator: SessionCoordinator): SessionCommands {
  return {
    activate: (accountId: string) => {
      // The coordinator publishes a safe failure state; the gate renders it.
      void coordinator.activate({ accountId }).catch(() => {});
    },
    signOut: () => {
      void coordinator.signOut().catch(() => {});
    },
  };
}

/** Random, unguessable operation ids for idempotent writes. */
export function createOperationId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Owns the concrete repository for one active session and closes it when `scope` disposes.
 * Always called inside the session gate's per-session child scope.
 */
export function openSessionRepository(
  scope: Scope,
  services: AppServices,
  session: SessionHandle,
): TaskRepository | null {
  if (!session.isActive) return null;
  const repository = services.createTaskRepository(session);
  scope.onCleanup(() => {
    repository.close();
  });
  return repository;
}
