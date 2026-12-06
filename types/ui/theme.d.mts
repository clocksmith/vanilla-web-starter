import { type DomChild } from '../dom/index.mjs';
/** Spacing and width tokens. Components read them as CSS variables; apps may override any of them. */
export type UiSpacing = {
    /** Vertical rhythm between sibling blocks, in CSS pixels at the default text size. */
    readonly gap: number;
    /** Padding inside the content area and cards. */
    readonly inset: number;
    /** Maximum readable width of the content column. */
    readonly contentWidth: number;
};
export declare const defaultSpacing: UiSpacing;
export type UiThemeProps = {
    /** Brand colour the palette is derived from, as any CSS colour. */
    readonly seedColor: string;
    /** `system` follows the user's operating-system preference. */
    readonly scheme?: 'light' | 'dark' | 'system';
    readonly fontFamily?: string;
    readonly spacing?: Partial<UiSpacing>;
    readonly children: DomChild;
};
/**
 * Establishes the theme for everything inside it. Sizes are emitted in `rem`, so the whole
 * interface scales with the user's text-size setting.
 */
export declare function UiTheme({ seedColor, scheme, fontFamily, spacing, children, }: UiThemeProps): HTMLDivElement;
/** Centres content in a readable column with the theme's inset. */
export declare function ContentArea({ children }: {
    readonly children: DomChild;
}): HTMLDivElement;
