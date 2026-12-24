import { Strings } from '../l10n/strings.mjs';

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

/**
 * Development identity plugin. Choosing a synthetic account is not credential authentication.
 * A production auth adapter owns session proof and revocation and supplies verified identities.
 */
export function createDemoAuth(coordinator) {
  return {
    choices: [
      { id: 'A', label: Strings.accountA },
      { id: 'B', label: Strings.accountB },
    ],
    ...createSessionCommands(coordinator),
  };
}

/** No-account mode still has one revocable lifetime for the guest's resources. */
export function createGuestAuth(coordinator) {
  const commands = createSessionCommands(coordinator);
  return {
    choices: [{ id: 'guest', label: Strings.guest }],
    activate: commands.activate,
    start: () => commands.activate('guest'),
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
export function openSessionRepository(scope, services, session) {
  if (!session.isActive) return null;
  const repository = services.createTaskRepository(session);
  scope.onCleanup(() => {
    repository.close();
  });
  return repository;
}
