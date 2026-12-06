import { el, setAttr, setChildren } from '../../dom/src/index.mjs';

const present = (child) => child !== undefined && child !== null && child !== false;

/**
 * A page that fills the viewport height: optional header and footer, and between them a side
 * pane beside a main pane. Each pane scrolls on its own. On a narrow screen the side pane sits
 * above the main pane. The four slots are created once, so content inside them keeps its state.
 */
export function createSplitLayout(initial) {
  const header = el('header', { className: 'ui-split-header' });
  const side = el('nav', { className: 'ui-split-side' });
  const main = el('main', { className: 'ui-split-main' });
  const footer = el('footer', { className: 'ui-split-footer' });
  const body = el('div', { className: 'ui-split-body' });
  const root = el('div', { className: 'ui-split' });

  const update = (next) => {
    setChildren(header, next.header);
    setChildren(side, next.side);
    setChildren(main, next.main);
    setChildren(footer, next.footer);
    setAttr(side, 'aria-label', next.sideLabel);
    setChildren(body, present(next.side) ? side : null, main);
    setChildren(
      root,
      present(next.header) ? header : null,
      body,
      present(next.footer) ? footer : null,
    );
  };

  update(initial);
  return { element: root, update };
}

/** Convenience builder returning the layout element directly. */
export function SplitLayout(props) {
  return createSplitLayout(props).element;
}
