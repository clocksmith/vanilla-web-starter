/**
 * Runs `mutate` (which adds or changes content inside `scroller`) without moving the reader:
 * someone at the bottom stays at the bottom, someone who scrolled up stays where they are.
 */
export declare function followBottom(scroller: Element, mutate: () => void): void;
export type LogEntry = {
    readonly key: string;
    readonly text: string;
    /** Accessible name of the entry, such as the author. */
    readonly label?: string | undefined;
    /** Still being produced: sets `aria-busy="true"`. */
    readonly busy?: boolean;
    /** Written as `data-*` attributes for styling, such as `{ kind: 'outgoing' }`. */
    readonly data?: Readonly<Record<string, string | undefined>>;
};
export type LogProps = {
    readonly label: string;
    readonly entries: readonly LogEntry[];
    /** Default `region`. `log` makes assistive technology announce every addition. */
    readonly role?: string;
};
export type LogHandle = {
    readonly element: HTMLDivElement;
    update(props: LogProps): void;
    /** Grows one entry's text in place. Returns false when there is no such entry. */
    appendText(key: string, text: string): boolean;
    /** The live element of one entry. */
    get(key: string): HTMLElement | undefined;
    isAtBottom(): boolean;
    scrollToBottom(): void;
};
/**
 * A labelled, keyboard-scrollable list of keyed text entries, such as a conversation. Updates go
 * through `followBottom`. Passing a different set of entries removes the old ones; call
 * `scrollToBottom` after switching to another conversation.
 */
export declare function createLog(initial: LogProps): LogHandle;
