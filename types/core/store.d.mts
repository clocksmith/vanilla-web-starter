/**
 * A value with listeners. Services write to it; views bind slices with `scope.bind`. Replace the
 * value, never mutate it, so a listener can tell what changed by comparing references.
 * Every changed set notifies synchronously; DOM signal batching does not batch this store.
 */
export type Store<T> = {
    get(): T;
    /** Stores `next`, or the result of `next(current)`. Setting the same value notifies nobody. */
    set(next: T | ((current: T) => T)): void;
    /** Calls `listener` after every change. Returns the function that removes it. */
    subscribe(listener: () => void): () => void;
};
/** Creates a store. A `T` that is itself a function must be set through an updater. */
export declare function createStore<T>(initial: T): Store<T>;
/** The part of `AbortSignal` this module needs, so it compiles without browser types. */
export type StopSignal = {
    readonly aborted: boolean;
    addEventListener(type: 'abort', listener: () => void, options?: {
        once?: boolean;
    }): void;
    removeEventListener(type: 'abort', listener: () => void): void;
};
export type FollowAfterLoadOptions<Snapshot, Event> = {
    /** Fetches the starting state. Called once, after `subscribe`. */
    readonly load: () => Promise<Snapshot>;
    /** Starts the live events. Returns the function that stops them. */
    readonly subscribe: (listener: (event: Event) => void) => () => void;
    readonly onSnapshot: (snapshot: Snapshot) => void;
    readonly onEvent: (event: Event) => void;
    /**
     * Called when `load` rejects or throws, or when applying the snapshot or a held event throws.
     * Following has already stopped by then.
     */
    readonly onError?: (error: unknown) => void;
    /** Aborting it is the same as calling the returned `stop`. */
    readonly signal?: StopSignal;
};
/**
 * Loads a snapshot and follows live events without losing or reordering any. It subscribes
 * first and holds the events that arrive while the snapshot loads; then it applies the snapshot,
 * then the held events in order, then each later event as it arrives.
 *
 * Returns `stop`. After `stop` no callback runs again, including for a load still in flight, so
 * starting a second follow after stopping the first can never show the first one's late result.
 */
export declare function followAfterLoad<Snapshot, Event>(options: FollowAfterLoadOptions<Snapshot, Event>): () => void;
