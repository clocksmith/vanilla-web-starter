export type ActionButtonProps = {
    readonly label: string;
    readonly pendingLabel: string;
    /** Omit to disable the button. */
    readonly onPress?: (() => void) | undefined;
    readonly pending?: boolean;
};
export type ActionButtonHandle = {
    readonly element: HTMLButtonElement;
    update(props: ActionButtonProps): void;
};
/** The primary action, updatable in place without losing focus. */
export declare function createActionButton(initial: ActionButtonProps): ActionButtonHandle;
/** Convenience builder returning the button element directly. */
export declare function ActionButton(props: ActionButtonProps): HTMLButtonElement;
