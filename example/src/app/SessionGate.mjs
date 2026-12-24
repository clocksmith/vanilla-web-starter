import { createSlot, setChildren } from '../../../packages/dom/src/index.mjs';

function branchKey(state) {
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
export function createSessionGate(scope, initialState, views) {
  const slot = createSlot();
  let activeKey = null;
  let activeFailure = null;
  let activeScope = null;

  const clearSlot = () => {
    setChildren(slot);
  };

  const update = (state) => {
    if (scope.disposed) return;
    const nextKey = branchKey(state);
    const nextFailure = state.status === 'failed' ? (state.failure ?? null) : null;
    if (
      nextKey === activeKey &&
      (state.status !== 'failed' || Object.is(nextFailure, activeFailure))
    )
      return;

    const priorScope = activeScope;
    activeScope = null;
    activeKey = null;
    activeFailure = null;
    clearSlot();
    priorScope?.dispose();

    const nextScope = scope.child();
    try {
      const session = state.session;
      let content;
      if (state.status === 'ready' && session?.isActive) {
        content = views.ready(session, nextScope);
      } else if (state.status === 'signedOut' || state.status === 'closed') {
        content = views.signedOut(nextScope);
      } else if (state.status === 'failed' && state.failure) {
        content = views.failure(state.failure, nextScope);
      } else {
        content = views.transitioning(nextScope);
      }
      if (nextScope.disposed) {
        clearSlot();
        return;
      }
      setChildren(slot, content);
      activeScope = nextScope;
      activeKey = nextKey;
      activeFailure = nextFailure;
    } catch (error) {
      try {
        nextScope.dispose();
      } catch {
        // Preserve view failure while ensuring partial scope resources are released.
      } finally {
        clearSlot();
      }
      throw error;
    }
  };

  update(initialState);
  return { element: slot, update };
}
