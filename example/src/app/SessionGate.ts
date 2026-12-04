import type { AppFailure, SessionHandle, SessionState } from '@vanilla-web-starter/core';
import { createSlot, setChildren, type DomChild, type Scope } from '@vanilla-web-starter/dom';

export type SessionGateViews = {
  readonly signedOut: (scope: Scope) => DomChild;
  readonly transitioning: (scope: Scope) => DomChild;
  readonly failure: (failure: AppFailure, scope: Scope) => DomChild;
  readonly ready: (session: SessionHandle, scope: Scope) => DomChild;
};

export type SessionGateHandle = {
  readonly element: HTMLElement;
  update(state: SessionState): void;
};

function branchKey(state: SessionState): string {
  const session = state.session;
  if (state.status === 'ready' && session?.isActive) return `ready:${session.key.id}`;
  if (state.status === 'signedOut' || state.status === 'closed') return 'signedOut';
  if (state.status === 'failed' && state.failure) return `failed:${state.failure.kind}`;
  return 'transitioning';
}

/**
 * Replaces the entire private subtree (including its navigation, local drafts, and child scope)
 * on every session transition. No state of a previous account can survive into the next one.
 */
export function createSessionGate(
  scope: Scope,
  initialState: SessionState,
  views: SessionGateViews,
): SessionGateHandle {
  const slot = createSlot();
  let activeKey: string | null = null;
  let activeScope: Scope | null = null;

  const update = (state: SessionState) => {
    if (scope.disposed) return;
    const nextKey = branchKey(state);
    if (nextKey === activeKey) return;
    activeScope?.dispose();
    activeScope = scope.child();
    activeKey = nextKey;

    const session = state.session;
    let content: DomChild;
    if (state.status === 'ready' && session?.isActive) {
      content = views.ready(session, activeScope);
    } else if (state.status === 'signedOut' || state.status === 'closed') {
      content = views.signedOut(activeScope);
    } else if (state.status === 'failed' && state.failure) {
      content = views.failure(state.failure, activeScope);
    } else {
      content = views.transitioning(activeScope);
    }
    setChildren(slot, content);
  };

  update(initialState);
  return { element: slot, update };
}
