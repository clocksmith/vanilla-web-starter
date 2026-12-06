export type GridColumn = {
    readonly key: string;
    readonly label: string;
    /** Cells in this column can be edited. Default false. */
    readonly editable?: boolean;
    /** Marks the column's cells `aria-readonly="true"` and refuses editing even when `editable`. */
    readonly readOnly?: boolean;
    /** `end` right-aligns the column, for numbers. */
    readonly align?: 'start' | 'end';
};
export type GridRow = {
    readonly key: string;
    /** Displayed text by column key. A missing column shows as empty. */
    readonly cells: Readonly<Record<string, string>>;
};
export type GridCell = {
    readonly rowKey: string;
    readonly columnKey: string;
};
export type GridProps = {
    readonly label: string;
    readonly columns: readonly GridColumn[];
    readonly rows: readonly GridRow[];
    /** Accessible name of the in-cell editor, such as "Edit Price, row 3". */
    readonly editorLabel: (cell: GridCell) => string;
    /** Text the editor opens with on Enter or F2. Defaults to the displayed text. */
    readonly editText?: (cell: GridCell) => string;
    /**
     * Store the typed text. Return `false` or an error message to refuse it: the editor then stays
     * open and is marked invalid. Update the cell from here with `setCell` or `update`; if you do
     * not, the cell shows the typed text.
     */
    readonly onCommit?: (cell: GridCell, text: string) => boolean | string | void;
    readonly onActiveChange?: (cell: GridCell) => void;
    /**
     * Sees every key pressed on a cell (not inside the editor) before the grid acts on it. Return
     * `true` or call `preventDefault` to take the key, for shortcuts such as undo.
     */
    readonly onKey?: (event: KeyboardEvent, cell: GridCell) => boolean | void;
};
export type GridHandle = {
    readonly element: HTMLTableElement;
    update(props: GridProps): void;
    /** Changes one cell's displayed text. An open editor keeps what was typed. */
    setCell(rowKey: string, columnKey: string, text: string): void;
    /** Moves the active cell. Focus follows only if it was already inside the grid. */
    setActive(rowKey: string, columnKey: string): void;
    getActive(): GridCell | null;
    /** Focuses the open editor, or else the active cell. */
    focus(): void;
};
/**
 * An ARIA grid with one active cell and in-cell editing. The grid is a single Tab stop; arrows,
 * Home and End move the active cell. Enter, F2 or a typed character opens the editor; Enter and
 * Tab commit, Escape cancels. All listeners are on the table itself, none per cell. Every row is
 * in the document: there is no windowing.
 */
export declare function createGrid(initial: GridProps): GridHandle;
