import type { AppFailure, SessionHandle, SessionState } from '@vanilla-web-starter/core';
import { Fragment, type Child } from '@vanilla-web-starter/dom';

/**
 * Replaces the entire private subtree (including its navigation and local drafts) on a switch.
 * Pass the coordinator's current state, not a value retained from an earlier render.
 */
export function SessionGate({
  state,
  signedOut,
  transitioning,
  failure,
  ready,
}: {
  readonly state: SessionState;
  readonly signedOut: () => Child;
  readonly transitioning: () => Child;
  readonly failure: (failure: AppFailure) => Child;
  readonly ready: (session: SessionHandle) => Child;
}) {
  const session = state.session;
  if (state.status === 'ready' && session?.isActive) {
    // A new session key unmounts everything below and mounts it fresh: no state of the previous
    // account, however deeply nested, survives into the next one.
    return <Fragment key={session.key.id}>{ready(session)}</Fragment>;
  }
  if (state.status === 'signedOut' || state.status === 'closed') return signedOut();
  if (state.status === 'failed' && state.failure) return failure(state.failure);
  return transitioning();
}
