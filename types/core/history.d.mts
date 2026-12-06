/**
 * Undo and redo for committed steps. A step is whatever the app needs to reverse and reapply one
 * user action: a single cell edit, or a group of edits that must undo together. The history only
 * keeps order; applying a step is the caller's job, so saving, selection and focus stay in one
 * place in the app.
 */
export type History<T> = {
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    /** Records a step the user just made. Clears anything that could have been redone. */
    record(step: T): void;
    /** Returns the step to reverse, or `undefined` when there is nothing to undo. */
    undo(): T | undefined;
    /** Returns the step to apply again, or `undefined` when there is nothing to redo. */
    redo(): T | undefined;
    clear(): void;
};
export declare function createHistory<T>({ limit }?: {
    readonly limit?: number;
}): History<T>;
