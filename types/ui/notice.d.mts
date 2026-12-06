import { type DomChild, type Scope } from '../dom/index.mjs';
export type Notify = (text: string) => void;
export type NoticeHostOptions = {
    readonly children?: DomChild;
    readonly durationMs?: number;
};
export type NoticeHostHandle = {
    readonly element: DocumentFragment;
    readonly notify: Notify;
};
/**
 * Hosts brief confirmations for everything inside it. The message region stays in the document, so
 * assistive technology announces each new notice without focus moving.
 */
export declare function createNoticeHost(scope: Scope, options?: NoticeHostOptions): NoticeHostHandle;
