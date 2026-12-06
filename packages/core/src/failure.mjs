export const failureKinds = [
  'unavailable',
  'validation',
  'conflict',
  'forbidden',
  'unauthenticated',
  'sessionExpired',
  'unexpected',
]         ;

/**
 * A safe category for presentation. `cause` is kept for debugging in memory only:
 * it is not enumerable and never appears in the message, `toString` or JSON.
 */
export class AppFailure extends Error {
           kind;

  constructor(kind, options                      = {}) {
    super(`AppFailure(${kind})`);
    this.name = 'AppFailure';
    this.kind = kind;
    Object.defineProperty(this, 'cause', { value: options.cause, enumerable: false });
  }

           toString() {
    return `AppFailure(${this.kind})`;
  }

  toJSON() {
    return { kind: this.kind };
  }
}

/** The failure kind of any thrown value; unknown errors are `unexpected`. */
export function failureKindOf(error) {
  return error instanceof AppFailure ? error.kind : 'unexpected';
}
