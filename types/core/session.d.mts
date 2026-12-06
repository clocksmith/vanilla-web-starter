import { Diagnostics } from './diagnostics.mjs';
import { AppFailure } from './failure.mjs';
export type SessionIdentity = {
    readonly accountId: string;
    readonly tenantId?: string;
};
/**
 * Identifies one activation. Two keys are the same session only if they are the same object:
 * signing in to the same account again yields a new key. `id` is a string form for places that
 * need a primitive key; it is unique within the page and carries no account data.
 */
export declare class SessionKey {
    readonly identity: SessionIdentity;
    readonly generation: number;
    readonly id: string;
    /** @internal Created only by SessionCoordinator. */
    constructor(identity: SessionIdentity, generation: number, owner: number);
}
export type SessionCleanup = () => void | Promise<void>;
/** A revocable capability. Check after each await before publishing or mutating. */
export declare class SessionHandle {
    #private;
    readonly key: SessionKey;
    /** @internal Created only by SessionCoordinator. */
    constructor(key: SessionKey);
    get isActive(): boolean;
    requireActive(): void;
    /** Registers cleanup and returns an idempotent unregister callback for scope teardown. */
    registerCleanup(cleanup: SessionCleanup): () => void;
}
export type SessionStatus = 'signedOut' | 'transitioning' | 'ready' | 'failed' | 'closed';
export type SessionState = {
    readonly status: SessionStatus;
    readonly session?: SessionHandle;
    readonly failure?: AppFailure;
};
export type SessionListener = (state: SessionState) => void;
/**
 * Owns the account boundary, not a backend's authentication protocol.
 *
 * Transitions revoke synchronously, serialize cleanup, and publish only the latest request.
 * Register resources (including credential cleanup) on the handle. App adapters must guard late
 * authentication and storage effects.
 */
export declare class SessionCoordinator {
    #private;
    readonly diagnostics: Diagnostics;
    constructor(options?: {
        diagnostics?: Diagnostics;
    });
    /** The current state. The same object is returned until the next transition. */
    get state(): SessionState;
    /** Delivers subsequent transitions. Arrow property so it can be passed as a callback. */
    readonly subscribe: (listener: SessionListener) => (() => void);
    /** Replays the current state, then delivers subsequent transitions. `onDone` runs on dispose. */
    watch(listener: SessionListener, onDone?: () => void): () => void;
    activate(identity: SessionIdentity, options?: {
        prepare?: (session: SessionHandle) => Promise<void>;
    }): Promise<void>;
    signOut(): Promise<void>;
    /** Revokes immediately; callers await cleanup before tearing down storage. */
    dispose(): Promise<void>;
}
