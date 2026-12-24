import { SessionCoordinator } from '../../packages/core/src/index.mjs';
import { createScope, el } from '../../packages/dom/src/index.mjs';
import { cleanup, render } from '../../packages/dom/src/testing.mjs';
import {
  afterEach,
  describe,
  expect,
  it,
  screen,
  userEvent,
  vi,
} from '../../tool/browser_test_lib.mjs';
import { createSessionGate } from '../src/app/SessionGate.mjs';

afterEach(cleanup);

function mountGate(scope, coordinator) {
  const gate = createSessionGate(scope, coordinator.state, {
    signedOut: () => el('p', null, 'signed out'),
    transitioning: () => el('p', null, 'switching'),
    failure: (failure) => el('p', null, `failed: ${failure.kind}`),
    ready: (session) =>
      el(
        'div',
        null,
        el('p', null, `account ${session.key.identity.accountId}`),
        el('input', { attrs: { 'aria-label': 'draft' } }),
      ),
  });
  scope.subscribe(
    (fn) => coordinator.subscribe(fn),
    () => gate.update(coordinator.state),
  );
  return gate;
}

describe('SessionGate', () => {
  it('replaces the private subtree, including local drafts, on every activation', async () => {
    const coordinator = new SessionCoordinator();
    render((scope) => mountGate(scope, coordinator).element);
    expect(screen.getByText('signed out')).toBeTruthy();

    await coordinator.activate({ accountId: 'A' });
    await userEvent.type(screen.getByLabelText('draft'), 'private to A');
    expect(screen.getByLabelText('draft')).toHaveProperty('value', 'private to A');

    await coordinator.activate({ accountId: 'B' });
    expect(screen.getByText('account B')).toBeTruthy();
    expect(screen.getByLabelText('draft')).toHaveProperty('value', '');

    // Signing in to the same account again is a new session, so it also starts clean.
    await userEvent.type(screen.getByLabelText('draft'), 'B draft');
    await coordinator.activate({ accountId: 'B' });
    expect(screen.getByLabelText('draft')).toHaveProperty('value', '');

    await coordinator.signOut();
    expect(screen.getByText('signed out')).toBeTruthy();
    await coordinator.dispose();
    expect(screen.getByText('signed out')).toBeTruthy();
  });

  it('shows no account content while switching or after a failed cleanup', async () => {
    const coordinator = new SessionCoordinator();
    render((scope) => mountGate(scope, coordinator).element);
    await coordinator.activate({ accountId: 'A' });
    let release;
    const lock = new Promise((resolve) => {
      release = resolve;
    });
    coordinator.state.session.registerCleanup(() => lock);
    const switching = coordinator.activate({ accountId: 'B' });
    expect(screen.getByText('switching')).toBeTruthy();
    expect(screen.queryByText('account A')).toBeNull();
    release();
    await switching;
    expect(screen.getByText('account B')).toBeTruthy();

    coordinator.state.session.registerCleanup(() => {
      throw new Error('private storage unavailable');
    });
    await coordinator.activate({ accountId: 'A' }).catch(() => {});
    expect(screen.getByText('failed: unexpected')).toBeTruthy();
    expect(screen.queryByText(/account/)).toBeNull();
    await coordinator.dispose().catch(() => {});
  });

  it('clears prior private DOM on view throw and re-renders consecutive failures of the same kind', () => {
    const scope = createScope();
    const root = document.body.appendChild(document.createElement('div'));
    const cleanedB = vi.fn();
    let throwOnB = true;
    const gate = createSessionGate(
      scope,
      { status: 'ready', session: { isActive: true, key: { id: 'sess-A' } } },
      {
        signedOut: () => el('p', null, 'signed out'),
        transitioning: () => el('p', null, 'switching'),
        failure: (failure) => el('p', null, `failure:${failure.kind}:${failure.message}`),
        ready: (session, childScope) => {
          if (session.key.id === 'sess-B') {
            childScope.onCleanup(cleanedB);
            if (throwOnB) throw new Error('render boom');
          }
          return el('p', null, `view:${session.key.id}`);
        },
      },
    );
    root.appendChild(gate.element);
    expect(root.textContent).toBe('view:sess-A');

    expect(() =>
      gate.update({ status: 'ready', session: { isActive: true, key: { id: 'sess-B' } } }),
    ).toThrow('render boom');
    expect(cleanedB).toHaveBeenCalledTimes(1);
    expect(root.textContent).toBe('');

    throwOnB = false;
    gate.update({ status: 'ready', session: { isActive: true, key: { id: 'sess-B' } } });
    expect(root.textContent).toBe('view:sess-B');

    gate.update({ status: 'failed', failure: { kind: 'unexpected', message: 'first' } });
    expect(root.textContent).toBe('failure:unexpected:first');
    gate.update({ status: 'failed', failure: { kind: 'unexpected', message: 'second' } });
    expect(root.textContent).toBe('failure:unexpected:second');

    root.remove();
    scope.dispose();
  });
});
