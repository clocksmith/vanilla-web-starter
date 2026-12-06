import { type FailureKind } from './failure.mjs';
export declare const diagnosticOperations: readonly ['sessionTransition', 'read', 'refresh', 'submit'];
export type DiagnosticOperation = (typeof diagnosticOperations)[number];
export declare const diagnosticOutcomes: readonly ['succeeded', 'failed', 'cancelled'];
export type DiagnosticOutcome = (typeof diagnosticOutcomes)[number];
/** Intentionally accepts no free text, identifiers, URLs or payloads. */
export type DiagnosticEvent = {
    readonly operation: DiagnosticOperation;
    readonly outcome: DiagnosticOutcome;
    readonly failure?: FailureKind;
    readonly elapsedMs?: number;
};
export type DiagnosticRecord = Readonly<Record<string, string | number>>;
export type DiagnosticSink = (event: DiagnosticRecord) => void;
/**
 * Copies only the allowed fields, and only when they hold an allowed value. A caller that
 * smuggles extra properties or free text past the type system still cannot get them out.
 */
export declare function serializeDiagnostic(event: DiagnosticEvent): DiagnosticRecord;
/** A failing diagnostic sink cannot interrupt a user operation. */
export declare class Diagnostics {
    #private;
    constructor(options?: {
        sink?: DiagnosticSink;
    });
    record(event: DiagnosticEvent): void;
}
