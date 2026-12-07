export type ToggleOption<T extends string = string> = {
    readonly value: T;
    readonly label: string;
};
export type ToggleGroupProps<T extends string = string> = {
    readonly label: string;
    readonly options: readonly ToggleOption<T>[];
    /** The option whose button is pressed. */
    readonly value: T;
    /** Called when a button other than the pressed one is activated. */
    readonly onChange: (value: T) => void;
};
export type ToggleGroupHandle<T extends string = string> = {
    readonly element: HTMLDivElement;
    update(props: ToggleGroupProps<T>): void;
};
/** A labelled group of buttons, exactly one of which is pressed. */
export declare function createToggleGroup<T extends string>(initial: ToggleGroupProps<T>): ToggleGroupHandle<T>;
export type StatusProps = {
    /** The accessible name of the readout, and the visible caption beside it. */
    readonly label: string;
    readonly value: string | number;
    /** Shows the value alone. The name is unchanged. */
    readonly hideLabel?: boolean;
};
export type StatusHandle = {
    readonly element: HTMLParagraphElement;
    /** The `role="status"` node. Its text is exactly the value. */
    readonly status: HTMLSpanElement;
    update(props: StatusProps): void;
};
/** A live readout such as a count. Assistive technology announces the new value when it changes. */
export declare function createStatus(initial: StatusProps): StatusHandle;
export type SelectableItem = {
    readonly key: string;
    readonly label: string;
    /** A second, quieter line. Shown, but not part of the accessible name. */
    readonly detail?: string | undefined;
    /** A short state such as "unread". Shown as a badge and appended to the accessible name. */
    readonly marker?: string | undefined;
    /** Optional accessible name override when the default `label` / `label marker` does not fit. */
    readonly ariaLabel?: string | undefined;
};
export type SelectableListProps = {
    readonly label: string;
    readonly items: readonly SelectableItem[];
    /** The item marked `aria-current="true"`, if any. */
    readonly currentKey?: string | undefined;
    readonly onSelect: (key: string) => void;
};
export type SelectableRow = {
    readonly element: HTMLLIElement;
    readonly button: HTMLButtonElement;
    /** Updates this row alone. Whether it is current does not change. */
    setItem(item: SelectableItem): void;
};
export type SelectableListHandle = {
    readonly element: HTMLUListElement;
    update(props: SelectableListProps): void;
    get(key: string): SelectableRow | undefined;
};
/**
 * A labelled list of choices, one of which may be current. Rows are keyed, so an update or a
 * reorder keeps each row's button, and focus stays on the item that had it.
 */
export declare function createSelectableList(initial: SelectableListProps): SelectableListHandle;
