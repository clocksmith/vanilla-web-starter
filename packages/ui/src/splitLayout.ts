import { el, setAttr, setChildren, type DomChild } from '@vanilla-web-starter/dom';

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

const present = (child: DomChild) => child !== undefined && child !== null && child !== false;

/**
 * A page that fills the viewport height: optional header and footer, and between them a side
 * pane beside a main pane. Each pane scrolls on its own. On a narrow screen the side pane sits
 * above the main pane. The four slots are created once, so content inside them keeps its state.
 */
export function createSplitLayout(initial: SplitLayoutProps): SplitLayoutHandle {
  const header = el('header', { className: 'ui-split-header' });
  const side = el('nav', { className: 'ui-split-side' });
  const main = el('main', { className: 'ui-split-main' });
  const footer = el('footer', { className: 'ui-split-footer' });
  const body = el('div', { className: 'ui-split-body' });
  const root = el('div', { className: 'ui-split' });

  const update = (next: SplitLayoutProps) => {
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
export function SplitLayout(props: SplitLayoutProps): HTMLDivElement {
  return createSplitLayout(props).element;
}
