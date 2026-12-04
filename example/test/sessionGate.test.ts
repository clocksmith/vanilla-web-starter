// @vitest-environment jsdom
import { SessionCoordinator } from '@vanilla-web-starter/core';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { el, type Scope } from '@vanilla-web-starter/dom';
import { cleanup, render } from '@vanilla-web-starter/dom/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { createSessionGate } from '../src/app/SessionGate';

afterEach(cleanup);

function mountGate(scope: Scope, coordinator: SessionCoordinator) {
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
    let release!: () => void;
    const lock = new Promise<void>((resolve) => {
      release = resolve;
    });
    coordinator.state.session!.registerCleanup(() => lock);
    const switching = coordinator.activate({ accountId: 'B' });
    expect(screen.getByText('switching')).toBeTruthy();
    expect(screen.queryByText('account A')).toBeNull();
    release();
    await switching;
    expect(screen.getByText('account B')).toBeTruthy();

    coordinator.state.session!.registerCleanup(() => {
      throw new Error('private storage unavailable');
    });
    await coordinator.activate({ accountId: 'A' }).catch(() => {});
    expect(screen.getByText('failed: unexpected')).toBeTruthy();
    expect(screen.queryByText(/account/)).toBeNull();
    await coordinator.dispose().catch(() => {});
  });
});
