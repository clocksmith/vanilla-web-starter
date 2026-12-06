import { type DomChild } from '../dom/index.mjs';
export type SplitLayoutProps = {
    readonly main: DomChild;
    /** The navigation or list pane. Omit it for a single full-height pane. */
    readonly side?: DomChild;
    /** Accessible name of the side pane's navigation landmark. */
    readonly sideLabel?: string | undefined;
    readonly header?: DomChild;
    readonly footer?: DomChild;
};
export type SplitLayoutHandle = {
    readonly element: HTMLDivElement;
    update(props: SplitLayoutProps): void;
};
/**
 * A page that fills the viewport height: optional header and footer, and between them a side
 * pane beside a main pane. Each pane scrolls on its own. On a narrow screen the side pane sits
 * above the main pane. The four slots are created once, so content inside them keeps its state.
 */
export declare function createSplitLayout(initial: SplitLayoutProps): SplitLayoutHandle;
/** Convenience builder returning the layout element directly. */
export declare function SplitLayout(props: SplitLayoutProps): HTMLDivElement;
