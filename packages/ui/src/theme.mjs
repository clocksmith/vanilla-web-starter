import { el } from '../../dom/src/index.mjs';

/** Spacing and width tokens. Components read them as CSS variables; apps may override any of them. */

export const defaultSpacing            = Object.freeze({ gap: 16, inset: 24, contentWidth: 760 });

/**
 * Establishes the theme for everything inside it. Sizes are emitted in `rem`, so the whole
 * interface scales with the user's text-size setting.
 */
export function UiTheme({
  seedColor,
  scheme = 'system',
  fontFamily,
  spacing,
  children,
}) {
  const tokens = { ...defaultSpacing, ...spacing };
  return el(
    'div',
    {
      className: 'ui-theme',
      dataset: { uiScheme: scheme },
      style: {
        '--ui-seed': seedColor,
        '--ui-gap': `${tokens.gap / 16}rem`,
        '--ui-inset': `${tokens.inset / 16}rem`,
        '--ui-content-width': `${tokens.contentWidth / 16}rem`,
        ...(fontFamily ? { '--ui-font': fontFamily } : {}),
      },
    },
    children,
  );
}

/** Centres content in a readable column with the theme's inset. */
export function ContentArea({ children }) {
  return el('div', { className: 'ui-content-area' }, children);
}
