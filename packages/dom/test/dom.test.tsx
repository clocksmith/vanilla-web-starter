// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  component,
  createContext,
  createSignal,
  defineLightElement,
  useContext,
  useState,
  useSyncExternalStore,
  type Child,
} from '../src/index.js';
import { act, cleanup, renderRoot } from '../src/testing.js';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('@vanilla-web-starter/dom', () => {
  it('reconciles keyed lists with LIS moves without recreating DOM nodes or dropping focus', () => {
    function RowList({ items }: { readonly items: readonly string[] }) {
      return (
        <ul>
          {items.map((item) => (
            <li key={item}>
              <button type="button" data-item={item}>
                {item}
              </button>
            </li>
          ))}
        </ul>
      );
    }

    const { container, rerender } = renderRoot(<RowList items={['a', 'b', 'c', 'd']} />);
    const getButtons = () =>
      Array.from(container.querySelectorAll('button')).map((el) => el.dataset.item);
    const btnB = container.querySelector('button[data-item="b"]') as HTMLButtonElement;
    const btnC = container.querySelector('button[data-item="c"]') as HTMLButtonElement;
    btnB.focus();

    rerender(<RowList items={['d', 'a', 'b', 'c']} />);
    expect(getButtons()).toEqual(['d', 'a', 'b', 'c']);
    expect(container.querySelector('button[data-item="b"]')).toBe(btnB);
    expect(container.querySelector('button[data-item="c"]')).toBe(btnC);
    expect(document.activeElement).toBe(btnB);
  });

  it('preserves conditional slot positions so sibling DOM identity and state do not shift', async () => {
    function Form({ showExtra }: { readonly showExtra: boolean }) {
      const [checked, setChecked] = useState(false);
      return (
        <div>
          {showExtra ? <span data-extra="true">extra</span> : null}
          <input
            aria-label="agree"
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.currentTarget.checked)}
          />
        </div>
      );
    }

    const { container, rerender } = renderRoot(<Form showExtra={false} />);
    const box = screen.getByRole('checkbox', { name: 'agree' }) as HTMLInputElement;
    await userEvent.click(box);
    expect(box.checked).toBe(true);

    rerender(<Form showExtra={true} />);
    expect(container.querySelector('[data-extra]')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'agree' })).toBe(box);
    expect(box.checked).toBe(true);
    // Extra appears before the checkbox in DOM order.
    const children = Array.from(container.firstElementChild!.children);
    expect(children[0]?.getAttribute('data-extra')).toBe('true');
    expect(children[1]).toBe(box);
  });

  it('preserves caret selection on controlled text inputs across updates', () => {
    const { container, rerender } = renderRoot(<input value="hello world" onChange={() => {}} />);
    const input = container.querySelector('input') as HTMLInputElement;
    input.focus();
    input.setSelectionRange(5, 5);

    rerender(<input value="hello brave world" onChange={() => {}} />);
    expect(input.value).toBe('hello brave world');
    expect(input.selectionStart).toBe(5);
    expect(input.selectionEnd).toBe(5);
  });

  it('creates SVG elements in SVG_NS and resets HTML namespace inside foreignObject', () => {
    const { container } = renderRoot(
      <svg viewBox="0 0 10 10" strokeWidth={2}>
        <path d="M0 0 L10 10" strokeLinecap="round" />
        <foreignObject>
          <div data-inside="true">HTML inside SVG</div>
        </foreignObject>
      </svg>,
    );
    const svg = container.querySelector('svg')!;
    const path = container.querySelector('path')!;
    const inner = container.querySelector('[data-inside]')!;
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.getAttribute('stroke-width')).toBe('2');
    expect(path.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(path.getAttribute('stroke-linecap')).toBe('round');
    expect(inner.namespaceURI).toBe('http://www.w3.org/1999/xhtml');
  });

  it('supports component(setup) id, afterRender, provide/inject, subscribe, and onCleanup', () => {
    const ThemeCtx = createContext('light');
    const source = createSignal(1);
    const cleaned: string[] = [];
    const rendered: string[] = [];

    const Child = component((ctx) => {
      const id = ctx.id();
      ctx.subscribe(source.subscribe);
      ctx.onCleanup(() => cleaned.push(`child:${id}`));
      ctx.afterRender(() => {
        rendered.push(`${ctx.inject(ThemeCtx)}:${source.get()}`);
      });
      return () => {
        const theme = ctx.inject(ThemeCtx);
        return (
          <p data-id={id} data-theme={theme} data-visible={true}>
            {`${theme}:${source.get()}`}
          </p>
        );
      };
    });

    const Parent = component((ctx) => {
      const setTheme = ctx.provide(ThemeCtx, 'dark');
      ctx.onCleanup(() => cleaned.push('parent'));
      return () => (
        <div>
          <button type="button" onClick={() => setTheme('amber')}>
            Switch
          </button>
          <Child />
        </div>
      );
    });

    const { container, unmount } = renderRoot(<Parent />);
    const p = container.querySelector('p')!;
    expect(p.textContent).toBe('dark:1');
    expect(p.dataset.id).toBeTruthy();
    expect(p.dataset.visible).toBe('true');
    expect(rendered).toEqual(['dark:1']);

    act(() => source.set(2));
    expect(container.querySelector('p')!.textContent).toBe('dark:2');
    expect(rendered).toEqual(['dark:1', 'dark:2']);

    act(() => (container.querySelector('button') as HTMLButtonElement).click());
    expect(container.querySelector('p')!.textContent).toBe('amber:2');

    unmount();
    expect(cleaned).toContain('parent');
    expect(cleaned.some((item) => item.startsWith('child:'))).toBe(true);
  });

  it('mounts and tears down Light-DOM custom elements cleanly', () => {
    const onDisconnect = vi.fn();
    const Inner = component((ctx) => {
      ctx.onCleanup(onDisconnect);
      return ({ label }: { readonly label: string }) => <span>{label}</span>;
    });

    defineLightElement<{ readonly label: string }>('x-test-widget', (props) => (
      <Inner label={props.label} />
    ));

    const el = document.createElement('x-test-widget') as HTMLElement & {
      props: { label: string } | null;
    };
    el.props = { label: 'first' };
    document.body.appendChild(el);
    expect(el.textContent).toBe('first');

    el.props = { label: 'second' };
    expect(el.textContent).toBe('second');

    el.remove();
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it('flushes invalidated components top-down by depth so unmounted children never zombie-render', () => {
    // Regression: Child subscribes first, Parent second; deleting item must unmount Child before Child runs.
    const listeners = new Set<() => void>();
    let items: Record<string, string> | null = { a: 'Alpha' };
    const subscribe = (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    };
    const childRenders: string[] = [];

    function Child({ id }: { readonly id: string }) {
      const state = useSyncExternalStore(subscribe, () => items);
      if (!state || !(id in state)) {
        throw new Error(`Zombie child rendered for missing item "${id}"`);
      }
      childRenders.push(state[id]!);
      return <span>{state[id]}</span>;
    }

    function Parent() {
      const state = useSyncExternalStore(subscribe, () => items);
      return <div>{state?.a ? <Child id="a" /> : <em>empty</em>}</div>;
    }

    const { container } = renderRoot(<Parent />);
    expect(container.textContent).toBe('Alpha');
    expect(childRenders).toEqual(['Alpha']);

    act(() => {
      items = null;
      for (const listener of [...listeners]) listener();
    });
    expect(container.textContent).toBe('empty');
    expect(childRenders).toEqual(['Alpha']);
  });

  it('disposes subscriptions registered during render or setup if initial mount throws', () => {
    const activeListeners = new Set<() => void>();
    const onSetupCleanup = vi.fn();
    const subscribe = (listener: () => void) => {
      activeListeners.add(listener);
      return () => {
        activeListeners.delete(listener);
      };
    };

    function HookThrower(): Child {
      useSyncExternalStore(subscribe, () => 1);
      throw new Error('render boom');
    }

    const SetupThrower = component((ctx) => {
      ctx.subscribe(subscribe);
      ctx.onCleanup(onSetupCleanup);
      return () => {
        throw new Error('setup render boom');
      };
    });

    expect(() => renderRoot(<HookThrower />)).toThrow('render boom');
    expect(activeListeners.size).toBe(0);

    expect(() => renderRoot(<SetupThrower />)).toThrow('setup render boom');
    expect(activeListeners.size).toBe(0);
    expect(onSetupCleanup).toHaveBeenCalledTimes(1);
  });

  it('detaches context subscribers on unmount so long-lived providers do not retain dead consumers', () => {
    const LongCtx = createContext('init');
    const renders: string[] = [];

    function Consumer({ label }: { readonly label: string }) {
      const val = useContext(LongCtx);
      renders.push(`${label}:${val}`);
      return <span>{`${label}:${val}`}</span>;
    }

    const { rerender } = renderRoot(
      <LongCtx.Provider value="v1">
        <Consumer label="live" />
      </LongCtx.Provider>,
    );
    expect(renders).toEqual(['live:v1']);

    // Unmount Consumer, keep LongCtx.Provider mounted across value change, then remount a fresh Consumer.
    rerender(
      <LongCtx.Provider value="v2">
        <span>none</span>
      </LongCtx.Provider>,
    );
    expect(renders).toEqual(['live:v1']);

    rerender(
      <LongCtx.Provider value="v3">
        <Consumer label="fresh" />
      </LongCtx.Provider>,
    );
    expect(renders).toEqual(['live:v1', 'fresh:v3']);
  });
});
