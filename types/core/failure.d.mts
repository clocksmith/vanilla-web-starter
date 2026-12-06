export declare const failureKinds: readonly ['unavailable', 'validation', 'conflict', 'forbidden', 'unauthenticated', 'sessionExpired', 'unexpected'];
export type FailureKind = (typeof failureKinds)[number];
/**
 * A safe category for presentation. `cause` is kept for debugging in memory only:
 * it is not enumerable and never appears in the message, `toString` or JSON.
 */
export declare class AppFailure extends Error {
    readonly kind: FailureKind;
    readonly cause: unknown;
    constructor(kind: FailureKind, options?: {
        cause?: unknown;
    });
    toString(): string;
    toJSON(): {
        kind: FailureKind;
    };
}
/** The failure kind of any thrown value; unknown errors are `unexpected`. */
export declare function failureKindOf(error: unknown): FailureKind;
