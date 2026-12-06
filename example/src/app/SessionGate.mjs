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
export function createSessionGate(
  scope,
  initialState,
  views,
) {
  const slot = createSlot();
  let activeKey                = null;
  let activeScope               = null;

  const update = (state) => {
    if (scope.disposed) return;
    const nextKey = branchKey(state);
    if (nextKey === activeKey) return;
    activeScope?.dispose();
    activeScope = scope.child();
    activeKey = nextKey;

    const session = state.session;
    let content;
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
