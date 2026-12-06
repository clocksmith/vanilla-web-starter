import { afterEach, describe, it } from 'node:test';
import { expect } from '../../../tool/browser_test_lib.mjs';
import { AppFailure, SessionCoordinator } from '../src/index.mjs';

const tick = () => new Promise      ((resolve) => setTimeout(resolve, 0));

function deferred          () {
  let resolve;
  const promise = new Promise   ((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('SessionCoordinator', () => {
  const coordinators                       = [];
  const create = () => {
    const coordinator = new SessionCoordinator();
    coordinators.push(coordinator);
    return coordinator;
  };
  afterEach(async () => {
    await Promise.all(coordinators.splice(0).map((coordinator) => coordinator.dispose()));
  });

  it('revokes synchronously on a switch and waits for cleanup', async () => {
    const coordinator = create();
    await coordinator.activate({ accountId: 'A' });
    const old = coordinator.state.session ;
    const cleanup = deferred();
    old.registerCleanup(() => cleanup.promise);
    const switching = coordinator.activate({ accountId: 'B' });
    expect(old.isActive).toBe(false);
    expect(coordinator.state.status).toBe('transitioning');
    expect(() => old.requireActive()).toThrow(AppFailure);
    await tick();
    expect(coordinator.state.session).toBeUndefined();
    cleanup.resolve();
    await switching;
    expect(coordinator.state.session .key.identity.accountId).toBe('B');
  });

  it('gives the same account and a tenant change distinct session keys', async () => {
    const coordinator = create();
    const identity = { accountId: 'A', tenantId: 'one' };
    await coordinator.activate(identity);
    const first = coordinator.state.session .key;
    await coordinator.signOut();
    await coordinator.activate(identity);
    const second = coordinator.state.session .key;
    await coordinator.activate({ accountId: 'A', tenantId: 'two' });
    const third = coordinator.state.session .key;
    expect(first).not.toBe(second);
    expect(second).not.toBe(third);
    expect(new Set([first.id, second.id, third.id]).size).toBe(3);
    // Keys from another coordinator never collide, and the id carries no account data.
    const other = create();
    await other.activate(identity);
    expect(other.state.session .key.id).not.toBe(first.id);
    expect(first.id).not.toContain('A');
  });

  it('does not let late preparation publish an obsolete session', async () => {
    const coordinator = create();
    const entered = deferred();
    const release = deferred();
    const readyAccounts           = [];
    coordinator.watch((state) => {
      if (state.session) readyAccounts.push(state.session.key.identity.accountId);
    });
    let activeWhenReleased;
    const first = coordinator.activate(
      { accountId: 'A' },
      {
        prepare: async (session) => {
          entered.resolve();
          await release.promise;
          activeWhenReleased = session.isActive;
        },
      },
    );
    await entered.promise;
    const second = coordinator.activate({ accountId: 'B' });
    release.resolve();
    await Promise.all([first, second]);
    await tick();
    expect(activeWhenReleased).toBe(false);
    expect(readyAccounts).toEqual(['B']);
  });

  it('keeps the account closed when cleanup fails, and lets the switch be retried', async () => {
    const coordinator = create();
    await coordinator.activate({ accountId: 'A' });
    let attempts = 0;
    let otherCleanup = 0;
    coordinator.state.session .registerCleanup(() => {
      if (++attempts === 1) throw new Error('private storage unavailable');
    });
    coordinator.state.session .registerCleanup(() => {
      otherCleanup++;
    });
    const failed = coordinator.activate({ accountId: 'B' });
    await expect(failed).rejects.toBeInstanceOf(AppFailure);
    // The underlying error is reachable in memory but never serialized.
    const failure = await failed.catch((error) => error);
    expect(String(failure)).toBe('AppFailure(unexpected)');
    expect(JSON.stringify(failure)).toBe('{"kind":"unexpected"}');
    expect(coordinator.state.status).toBe('failed');
    expect(coordinator.state.session).toBeUndefined();
    await coordinator.activate({ accountId: 'B' });
    expect(coordinator.state.status).toBe('ready');
    expect(attempts).toBe(2);
    expect(otherCleanup).toBe(1);
  });

  it('revokes pending work and ends subscriptions on dispose', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate({ accountId: 'A' });
    const handle = coordinator.state.session ;
    let cleaned = 0;
    handle.registerCleanup(() => {
      cleaned++;
    });
    const done = deferred();
    const seen                           = [];
    coordinator.watch((state) => seen.push(state.status), done.resolve);
    const closing = coordinator.dispose();
    expect(handle.isActive).toBe(false);
    await closing;
    await done.promise;
    await coordinator.dispose();
    expect(cleaned).toBe(1);
    expect(seen).toEqual(['ready', 'closed']);
    await expect(coordinator.activate({ accountId: 'B' })).rejects.toThrow('closed');
    // A late subscriber gets nothing further and cannot keep the coordinator alive.
    const late           = [];
    coordinator.subscribe((state) => late.push(state.status))();
    expect(late).toEqual([]);
  });

  it('returns the same state object until the next transition', async () => {
    const coordinator = create();
    await coordinator.activate({ accountId: 'A' });
    expect(coordinator.state).toBe(coordinator.state);
    const before = coordinator.state;
    await coordinator.signOut();
    expect(coordinator.state).not.toBe(before);
  });

  it('unregisters cleanups, preserves LIFO retry order, and lets failed dispose retry', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate({ accountId: 'A' });
    const session = coordinator.state.session ;
    const order           = [];
    let failFirst = true;
    let failSecond = true;
    session.registerCleanup(() => {
      order.push('first');
      if (failFirst) {
        failFirst = false;
        throw new Error('first transient error');
      }
    });
    const unregisterRemoved = session.registerCleanup(() => {
      order.push('removed');
    });
    unregisterRemoved();
    unregisterRemoved();
    session.registerCleanup(() => {
      order.push('second');
      if (failSecond) {
        failSecond = false;
        throw new Error('second transient error');
      }
    });

    let doneCount = 0;
    coordinator.watch(
      () => {},
      () => doneCount++,
    );
    await expect(coordinator.dispose()).rejects.toBeInstanceOf(AppFailure);
    expect(doneCount).toBe(1);
    await coordinator.dispose();
    expect(order).toEqual(['second', 'first', 'second', 'first']);
  });

  it('completes teardown across all subscribers, cleanups, and onDone callbacks when a subscriber or onDone throws on dispose', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate({ accountId: 'A' });
    let cleaned = 0;
    coordinator.state.session.registerCleanup(() => {
      cleaned++;
    });

    const seen = [];
    const doneCalls = [];
    coordinator.watch(
      (state) => {
        seen.push(`first:${state.status}`);
        if (state.status === 'closed') throw new Error('subscriber boom');
      },
      () => {
        doneCalls.push('first');
        throw new Error('done boom');
      },
    );
    coordinator.watch(
      (state) => seen.push(`second:${state.status}`),
      () => doneCalls.push('second'),
    );

    await expect(coordinator.dispose()).rejects.toThrow('subscriber boom');
    expect(cleaned).toBe(1);
    expect(seen).toEqual(['first:ready', 'second:ready', 'first:closed', 'second:closed']);
    expect(doneCalls).toEqual(['first', 'second']);
    expect(await coordinator.dispose()).toBeUndefined();
  });

  it('prefers cleanup failure over subscriber failure on dispose and preserves cleanup retry', async () => {
    const coordinator = new SessionCoordinator();
    await coordinator.activate({ accountId: 'A' });
    let cleanupAttempts = 0;
    coordinator.state.session.registerCleanup(() => {
      cleanupAttempts++;
      if (cleanupAttempts === 1) throw new Error('cleanup boom');
    });

    const seen = [];
    let doneCount = 0;
    coordinator.watch(
      (state) => {
        seen.push(state.status);
        if (state.status === 'closed') throw new Error('subscriber boom');
      },
      () => doneCount++,
    );

    await expect(coordinator.dispose()).rejects.toBeInstanceOf(AppFailure);
    expect(seen).toEqual(['ready', 'closed']);
    expect(doneCount).toBe(1);
    expect(await coordinator.dispose()).toBeUndefined();
    expect(cleanupAttempts).toBe(2);
  });

  it('finishes session cleanup when a subscriber throws during transitioning', async () => {
    const coordinator = create();
    await coordinator.activate({ accountId: 'A' });
    let cleaned = 0;
    coordinator.state.session.registerCleanup(() => {
      cleaned++;
    });

    const seen = [];
    const offFirst = coordinator.subscribe((state) => {
      seen.push(`first:${state.status}`);
      if (state.status === 'transitioning') throw new Error('transition listener boom');
    });
    coordinator.subscribe((state) => seen.push(`second:${state.status}`));

    await expect(coordinator.signOut()).rejects.toThrow('transition listener boom');
    expect(cleaned).toBe(1);
    expect(seen).toEqual(['first:transitioning', 'second:transitioning', 'first:signedOut', 'second:signedOut']);

    offFirst();
    await coordinator.activate({ accountId: 'B' });
    expect(coordinator.state.session.key.identity.accountId).toBe('B');
  });
});
