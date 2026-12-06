export type TextFieldProps = {
    readonly label: string;
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly type?: 'text' | 'search';
    readonly placeholder?: string;
    readonly hint?: string | undefined;
    readonly errorMessage?: string | undefined;
    /** Hides the label visually. It is still the input's accessible name. */
    readonly hideLabel?: boolean;
    /** Escape empties a non-empty field and reports `''` through `onChange`. */
    readonly clearOnEscape?: boolean;
    readonly disabled?: boolean;
};
export type TextFieldHandle = {
    readonly element: HTMLDivElement;
    readonly input: HTMLInputElement;
    update(props: TextFieldProps): void;
};
/** A labelled single-line input. Updates in place, so typing keeps focus and caret. */
export declare function createTextField(initial: TextFieldProps): TextFieldHandle;
export type ComposerProps = {
    readonly label: string;
    readonly value: string;
    readonly onChange: (value: string) => void;
    /** Called by the button and by the primary modifier + Enter, only while submitting is allowed. */
    readonly onSubmit: () => void;
    readonly submitLabel: string;
    /** Button text while `pending`. Defaults to `submitLabel`. */
    readonly pendingLabel?: string;
    /** Default true. */
    readonly canSubmit?: boolean;
    /** A submit is in flight: the button is disabled and marked busy. The text stays editable. */
    readonly pending?: boolean;
    readonly placeholder?: string;
    readonly hint?: string | undefined;
    readonly errorMessage?: string | undefined;
    readonly hideLabel?: boolean;
    readonly rows?: number;
};
export type ComposerHandle = {
    readonly element: HTMLDivElement;
    readonly input: HTMLTextAreaElement;
    readonly submitButton: HTMLButtonElement;
    update(props: ComposerProps): void;
};
/**
 * A labelled textarea with a submit button. Cmd+Enter (Apple) or Ctrl+Enter (elsewhere) submits.
 * Nothing submits while an input method is composing, and an outside value update leaves the
 * text alone until the composition ends.
 */
export declare function createComposer(initial: ComposerProps): ComposerHandle;
