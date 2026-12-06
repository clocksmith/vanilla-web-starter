import { type DomChild } from '../dom/index.mjs';
/** Ordinary page structure. Feature code supplies content, never layout values. */
export declare function PageSurface({ title, children, }: {
    readonly title: string;
    readonly children: DomChild;
}): HTMLDivElement;
/** Vertical content rhythm shared by pages, forms and cards. */
export declare function Section({ children }: {
    readonly children: DomChild;
}): HTMLDivElement;
/** A row of related actions that wraps on narrow screens. */
export declare function ActionGroup({ children }: {
    readonly children: DomChild;
}): HTMLDivElement;
export type SecondaryActionProps = {
    readonly label: string;
    readonly onPress?: (() => void) | undefined;
};
export type SecondaryActionHandle = {
    readonly element: HTMLButtonElement;
    update(props: SecondaryActionProps): void;
};
/** A low-emphasis action whose label and press handler update in place. Omit `onPress` to disable it. */
export declare function createSecondaryAction(initial: SecondaryActionProps): SecondaryActionHandle;
/** A low-emphasis action. Omit `onPress` to disable it. */
export declare function SecondaryAction(props: SecondaryActionProps): HTMLButtonElement;
export type SectionHeadingProps = {
    readonly title: string;
    readonly eyebrow?: string;
    readonly description?: string;
};
export type SectionHeadingHandle = {
    readonly element: HTMLDivElement;
    update(props: SectionHeadingProps): void;
};
export declare function createSectionHeading(initial: SectionHeadingProps): SectionHeadingHandle;
export declare function SectionHeading(props: SectionHeadingProps): HTMLDivElement;
export declare function ContentCard({ children }: {
    readonly children: DomChild;
}): HTMLDivElement;
export declare function BodyCopy({ children, tone, live, }: {
    readonly children: string;
    readonly tone?: 'default' | 'error';
    readonly live?: boolean;
}): HTMLParagraphElement;
export type ActionTileProps = {
    readonly title: string;
    readonly status: DomChild;
    readonly onPress: () => void;
    readonly highlighted?: boolean;
};
export type ActionTileHandle = {
    readonly element: HTMLButtonElement;
    update(props: ActionTileProps): void;
};
/** A navigable resource, independent of models, repositories or accounts. */
export declare function createActionTile(initial: ActionTileProps): ActionTileHandle;
export type StatusBadgeProps = {
    readonly label: string;
    readonly highlighted?: boolean;
};
export type StatusBadgeHandle = {
    readonly element: HTMLSpanElement;
    update(props: StatusBadgeProps): void;
};
export declare function createStatusBadge(initial: StatusBadgeProps): StatusBadgeHandle;
export declare function StatusBadge(props: StatusBadgeProps): HTMLSpanElement;
export type NoteInputProps = {
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly label: string;
    readonly hint: string;
    readonly readOnly?: boolean;
    readonly errorMessage?: string | undefined;
};
export type NoteInputHandle = {
    readonly element: HTMLDivElement;
    update(props: NoteInputProps): void;
};
/** A labelled multi-line text field. Updates in place so typing never loses focus or selection. */
export declare function createNoteInput(initial: NoteInputProps): NoteInputHandle;
