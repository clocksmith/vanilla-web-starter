import { type DomChild } from '../dom/index.mjs';
export type AsyncContentProps = {
    readonly loadingLabel: string;
    readonly emptyLabel: string;
    readonly retryLabel: string;
    /** Rendered whenever present, including during a refresh and beside a recoverable error. */
    readonly content?: DomChild;
    readonly loading?: boolean;
    readonly errorMessage?: string | undefined;
    readonly onRetry?: (() => void) | undefined;
};
export type AsyncContentHandle = {
    readonly element: HTMLDivElement;
    update(props: AsyncContentProps): void;
};
/**
 * Retains same-session content during refresh and recoverable errors.
 * Keeps the status region mounted permanently so assistive technology announces the first error.
 */
export declare function createAsyncContent(initial: AsyncContentProps): AsyncContentHandle;
/** Convenience builder returning the root element directly. */
export declare function AsyncContent(props: AsyncContentProps): HTMLDivElement;
