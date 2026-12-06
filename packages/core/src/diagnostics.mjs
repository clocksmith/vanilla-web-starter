import { failureKinds } from './failure.mjs';

export const diagnosticOperations = ['sessionTransition', 'read', 'refresh', 'submit']         ;

export const diagnosticOutcomes = ['succeeded', 'failed', 'cancelled']         ;

/** Intentionally accepts no free text, identifiers, URLs or payloads. */

/**
 * Copies only the allowed fields, and only when they hold an allowed value. A caller that
 * smuggles extra properties or free text past the type system still cannot get them out.
 */
export function serializeDiagnostic(event) {
  const record                                  = {
    operation: diagnosticOperations.includes(event.operation) ? event.operation : 'read',
    outcome: diagnosticOutcomes.includes(event.outcome) ? event.outcome : 'failed',
  };
  if (event.failure !== undefined && failureKinds.includes(event.failure)) {
    record.failure = event.failure;
  }
  if (typeof event.elapsedMs === 'number' && Number.isFinite(event.elapsedMs)) {
    record.elapsedMs = Math.round(event.elapsedMs);
  }
  return Object.freeze(record);
}

/** A failing diagnostic sink cannot interrupt a user operation. */
export class Diagnostics {
           #sink;

  constructor(options                            = {}) {
    this.#sink = options.sink;
  }

  record(event) {
    try {
      this.#sink?.(serializeDiagnostic(event));
    } catch {
      // Logging its own failure could recurse or expose the sink's payload.
    }
  }
}
