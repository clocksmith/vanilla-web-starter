import { SessionCoordinator } from '../../../packages/core/src/index.mjs';

/** A repository whose lifetime composition owns. */

/** Everything the app needs from outside the DOM layer. Tests supply their own. */

/** Commands for changing account. Failures surface through the session state, not as throws. */
export function createSessionCommands(coordinator) {
  return {
    activate: (accountId) => {
      // The coordinator publishes a safe failure state; the gate renders it.
      void coordinator.activate({ accountId }).catch(() => {});
    },
    signOut: () => {
      void coordinator.signOut().catch(() => {});
    },
  };
}

/** Random, unguessable operation ids for idempotent writes. */
export function createOperationId() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Owns the concrete repository for one active session and closes it when `scope` disposes.
 * Always called inside the session gate's per-session child scope.
 */
export function openSessionRepository(
  scope,
  services,
  session,
) {
  if (!session.isActive) return null;
  const repository = services.createTaskRepository(session);
  scope.onCleanup(() => {
    repository.close();
  });
  return repository;
}
