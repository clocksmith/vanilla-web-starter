import { el } from '../../dom/src/index.mjs';
import { cleanup, render } from '../../dom/src/testing.mjs';
import { afterEach, beforeEach, describe, expect, fireEvent, it, screen, userEvent, vi, within } from '../../../tool/browser_test_lib.mjs';
import {
  createComposer,
  createLog,
  createSelectableList,
  createSplitLayout,
  createStatus,
  createTextField,
  createToggleGroup,
  followBottom,
  isComposingKey,
  isPrimaryModifier,
} from '../src/index.mjs';

function setPlatform(platform) {
  Object.defineProperty(window.navigator, 'platform', { value: platform, configurable: true });
}

/** Counts every node under `root`, to prove repeated updates build nothing new. */
const nodeCount = (root) =>
  1 + Array.from(root.childNodes).reduce((sum, child) => sum + nodeCount(child), 0);

/** Runs `cycle` 50 times and asserts that no node and no listener was added. */
function expectStable(root, cycle) {
  cycle(-1);
  const nodes = nodeCount(root);
  const listen = vi.spyOn(EventTarget.prototype, 'addEventListener');
  for (let i = 0; i < 50; i += 1) cycle(i);
  expect(nodeCount(root)).toBe(nodes);
  expect(listen).not.toHaveBeenCalled();
  listen.mockRestore();
}

beforeEach(() => setPlatform('Linux x86_64'));
afterEach(cleanup);

describe('isPrimaryModifier and isComposingKey', () => {
  it('uses Ctrl off Apple platforms and Cmd on them', () => {
    // Dispatched on a real node, so the platform is read from that node's own window.
    const key = (init) => {
      const event = new KeyboardEvent('keydown', init);
      document.body.dispatchEvent(event);
      return event;
    };
    expect(isPrimaryModifier(key({ ctrlKey: true }))).toBe(true);
    expect(isPrimaryModifier(key({ metaKey: true }))).toBe(false);
    setPlatform('MacIntel');
    expect(isPrimaryModifier(key({ metaKey: true }))).toBe(true);
    expect(isPrimaryModifier(key({ ctrlKey: true }))).toBe(false);
    expect(isPrimaryModifier(key({}))).toBe(false);
  });

  it('recognises keys that belong to an input method', () => {
    expect(isComposingKey(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false);
    expect(isComposingKey(new KeyboardEvent('keydown', { isComposing: true }))).toBe(true);
    expect(isComposingKey(new KeyboardEvent('keydown', { keyCode: 229 }))).toBe(true);
  });
});

describe('createTextField', () => {
  function setup(overrides                          = {}) {
    const onChange = vi.fn();
    const props                 = { label: 'Search', value: '', onChange, ...overrides };
    const field = createTextField(props);
    render(() => field.element);
    return { field, props, onChange };
  }

  it('is named by its label, also when the label is hidden, and reports typing', async () => {
    const { field, props, onChange } = setup({ type: 'search', hideLabel: true });
    const input = screen.getByRole('searchbox', { name: 'Search' });
    await userEvent.type(input, 'ab');
    expect(onChange).toHaveBeenLastCalledWith('ab');
    field.update({ ...props, type: 'text', hideLabel: false });
    expect(screen.getByRole('textbox', { name: 'Search' })).toBe(input);
  });

  it('keeps focus and caret when the value is updated from outside', async () => {
    const { field, props } = setup({ value: 'hello' });
    const input = screen.getByRole                  ('textbox', { name: 'Search' });
    input.focus();
    input.setSelectionRange(2, 2);
    field.update({ ...props, value: 'hello world' });
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('hello world');
    expect(input.selectionStart).toBe(2);
  });

  it('clears on Escape only when asked to', async () => {
    const { field, props, onChange } = setup({ value: 'abc' });
    const input = screen.getByRole                  ('textbox', { name: 'Search' });
    await userEvent.type(input, '{Escape}');
    expect(input.value).toBe('abc');
    field.update({ ...props, value: 'abc', clearOnEscape: true });
    await userEvent.type(input, '{Escape}');
    expect(input.value).toBe('');
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('describes the input with its hint and error', () => {
    const { field, props } = setup({ hint: 'By title' });
    const input = screen.getByRole('textbox', { name: 'Search' });
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByText('By title').id);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    field.update({ ...props, errorMessage: 'Too short' });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(
      `${screen.getByText('By title').id} ${screen.getByText('Too short').id}`,
    );
  });

  it('adds no nodes or listeners over repeated updates', () => {
    const { field, props } = setup();
    expectStable(field.element, (i) => field.update({ ...props, value: `v${i % 3}`, hint: 'h' }));
  });
});

describe('createComposer', () => {
  function setup(overrides                         = {}) {
    const onSubmit = vi.fn();
    const onChange = vi.fn();
    const props                = {
      label: 'Reply',
      value: 'hi',
      submitLabel: 'Send',
      pendingLabel: 'Sending',
      onChange,
      onSubmit,
      ...overrides,
    };
    const composer = createComposer(props);
    render(() => composer.element);
    const input = screen.getByRole                     ('textbox', { name: 'Reply' });
    return { composer, props, onSubmit, onChange, input };
  }

  it('submits from the button and from the platform modifier with Enter', async () => {
    const { onSubmit, input } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await userEvent.type(input, '{Control>}{Enter}{/Control}');
    expect(onSubmit).toHaveBeenCalledTimes(2);
    await userEvent.type(input, '{Meta>}{Enter}{/Meta}');
    await userEvent.type(input, '{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(2);
    setPlatform('MacIntel');
    await userEvent.type(input, '{Meta>}{Enter}{/Meta}');
    expect(onSubmit).toHaveBeenCalledTimes(3);
  });

  it('disables the button and ignores the shortcut when it cannot submit or is pending', async () => {
    const { composer, props, onSubmit, input } = setup({ canSubmit: false });
    const button = screen.getByRole                   ('button', { name: 'Send' });
    expect(button.disabled).toBe(true);
    await userEvent.type(input, '{Control>}{Enter}{/Control}');
    composer.update({ ...props, canSubmit: true, pending: true });
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Sending');
    expect(button.getAttribute('aria-busy')).toBe('true');
    await userEvent.type(input, '{Control>}{Enter}{/Control}');
    expect(onSubmit).not.toHaveBeenCalled();
    composer.update({ ...props, canSubmit: true });
    expect(button.disabled).toBe(false);
  });

  it('never submits during an input-method composition', () => {
    const { onSubmit, input } = setup();
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true, isComposing: true });
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true, keyCode: 229 });
    fireEvent.compositionStart(input);
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('leaves focus, selection and a composition alone on an outside value update', () => {
    const { composer, props, input } = setup({ value: 'hello' });
    input.focus();
    input.setSelectionRange(1, 3);
    composer.update({ ...props, value: 'hello there' });
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3]);
    fireEvent.compositionStart(input);
    composer.update({ ...props, value: 'replaced' });
    expect(input.value).toBe('hello there');
    fireEvent.compositionEnd(input);
    composer.update({ ...props, value: 'replaced' });
    expect(input.value).toBe('replaced');
  });

  it('adds no nodes or listeners over repeated updates', () => {
    const { composer, props } = setup();
    expectStable(composer.element, (i) =>
      composer.update({ ...props, value: `v${i}`, pending: i % 2 === 0, canSubmit: i % 3 !== 0 }),
    );
  });
});

describe('createToggleGroup', () => {
  const options = [
    { value: 'all', label: 'All' },
    { value: 'unread', label: 'Unread' },
  ]         ;

  it('keeps exactly one button pressed and reports a new choice', async () => {
    const onChange = vi.fn();
    const group = createToggleGroup({ label: 'Filter', options, value: 'all', onChange });
    render(() => group.element);
    const root = screen.getByRole('group', { name: 'Filter' });
    const unread = within(root).getByRole('button', { name: 'Unread' });
    expect(within(root).getByRole('button', { pressed: true }).textContent).toBe('All');
    await userEvent.click(within(root).getByRole('button', { name: 'All' }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(unread);
    expect(onChange).toHaveBeenCalledWith('unread');
    group.update({ label: 'Filter', options, value: 'unread', onChange });
    expect(within(root).getAllByRole('button', { pressed: true })).toEqual([unread]);
    expect(document.activeElement).toBe(unread);
  });

  it('updates options in place and stays stable over repeated updates', () => {
    const onChange = vi.fn();
    const group = createToggleGroup        ({ label: 'Filter', options, value: 'all', onChange });
    render(() => group.element);
    const all = screen.getByRole('button', { name: 'All' });
    group.update({
      label: 'Filter',
      options: [
        { value: 'done', label: 'Done' },
        { value: 'all', label: 'Everything' },
      ],
      value: 'all',
      onChange,
    });
    expect(screen.getByRole('button', { name: 'Everything' })).toBe(all);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Done', 'Everything']);
    expectStable(group.element, (i) =>
      group.update({ label: 'Filter', options, value: options[(i + 2) % 2] .value, onChange }),
    );
  });
});

describe('createStatus', () => {
  it('holds exactly the value and takes its name from the label', () => {
    const readout = createStatus({ label: 'Unread', value: 3 });
    render(() => readout.element);
    const status = screen.getByRole('status', { name: 'Unread' });
    expect(status.textContent).toBe('3');
    readout.update({ label: 'Unread', value: 4, hideLabel: true });
    expect(screen.getByRole('status', { name: 'Unread' })).toBe(status);
    expect(status.textContent).toBe('4');
    expectStable(readout.element, (i) => readout.update({ label: 'Unread', value: i % 5 }));
  });
});

describe('createSelectableList', () => {
  const items                   = [
    { key: 'a', label: 'Alpha', detail: 'First line', marker: 'unread' },
    { key: 'b', label: 'Beta' },
    { key: 'c', label: 'Gamma' },
  ];

  function setup() {
    const onSelect = vi.fn();
    const props = { label: 'Conversations', items, currentKey: 'b', onSelect };
    const list = createSelectableList(props);
    render(() => list.element);
    return { list, props, onSelect, root: screen.getByRole('list', { name: 'Conversations' }) };
  }

  it('names each item, marks one current and reports a selection', async () => {
    const { root, onSelect } = setup();
    expect(within(root).getAllByRole('listitem')).toHaveLength(3);
    const alpha = within(root).getByRole('button', { name: 'Alpha unread' });
    expect(alpha.getAttribute('aria-current')).toBeNull();
    expect(within(root).getByRole('button', { current: true }).textContent).toBe('Beta');
    await userEvent.click(alpha);
    expect(onSelect).toHaveBeenCalledWith('a');
  });

  it('keeps focus on the same item across updates and reorders', () => {
    const { list, props, root } = setup();
    const gamma = within(root).getByRole('button', { name: 'Gamma' });
    gamma.focus();
    list.update({ ...props, items: [items[2] , items[0] , items[1] ], currentKey: 'c' });
    expect(document.activeElement).toBe(gamma);
    expect(gamma.getAttribute('aria-current')).toBe('true');
    expect(within(root).getAllByRole('button')[0]).toBe(gamma);
    list.update({ ...props, items: [items[1] , items[2] ] });
    expect(document.activeElement).toBe(gamma);
    expect(within(root).getAllByRole('listitem')).toHaveLength(2);
  });

  it('updates one row through get without touching the others', () => {
    const { list, root } = setup();
    const before = within(root).getAllByRole('button');
    list.get('b') .setItem({ key: 'b', label: 'Beta', marker: '2 new' });
    expect(within(root).getByRole('button', { name: 'Beta 2 new' })).toBe(before[1]);
    expect(before[1] .getAttribute('aria-current')).toBe('true');
    expect(within(root).getAllByRole('button')).toEqual(before);
    expect(list.get('missing')).toBeUndefined();

    list.get('b').setItem({ key: 'b', label: 'Beta', marker: '2 new', ariaLabel: 'Beta, 2 new' });
    expect(within(root).getByRole('button', { name: 'Beta, 2 new' })).toBe(before[1]);
  });

  it('adds no nodes or listeners over repeated updates', () => {
    const { list, props } = setup();
    expectStable(list.element, (i) =>
      list.update({
        ...props,
        items: i % 2 === 0 ? items : [items[2] , items[1] , items[0] ],
        currentKey: items[(i + 3) % 3] .key,
      }),
    );
  });
});

/** Supplies deterministic scroll geometry for unit tests in any host. */
function fakeScroll(element, clientHeight, height) {
  let top = 0;
  Object.defineProperty(element, 'clientHeight', { get: () => clientHeight, configurable: true });
  Object.defineProperty(element, 'scrollHeight', { get: height, configurable: true });
  Object.defineProperty(element, 'scrollTop', {
    get: () => top,
    set: (next) => {
      top = Math.max(0, Math.min(height(), Number(next) || 0));
    },
    configurable: true,
  });
}

describe('followBottom and createLog', () => {
  it('follows the bottom only for a reader who is already there', () => {
    const scroller = el('div');
    let height = 300;
    fakeScroll(scroller, 100, () => height);
    scroller.scrollTop = 200;
    followBottom(scroller, () => {
      height = 400;
    });
    expect(scroller.scrollTop).toBe(400);
    scroller.scrollTop = 120;
    followBottom(scroller, () => {
      height = 500;
    });
    expect(scroller.scrollTop).toBe(120);
  });

  const entries             = [
    { key: 'm1', text: 'Hello', label: 'Ada', data: { kind: 'incoming' } },
    { key: 'm2', text: 'Thinking', label: 'Bot', busy: true, data: { kind: 'outgoing' } },
  ];

  it('is a labelled region of entries with busy state and data attributes', () => {
    const log = createLog({ label: 'Messages', entries });
    render(() => log.element);
    const region = screen.getByRole('region', { name: 'Messages' });
    const bot = within(region).getByRole('article', { name: 'Bot' });
    expect(bot.getAttribute('aria-busy')).toBe('true');
    expect(bot.dataset.kind).toBe('outgoing');
    log.update({
      label: 'Messages',
      role: 'log',
      entries: [
        entries[0] ,
        { key: 'm2', text: 'Thinking', label: 'Bot', data: { stopped: 'true' } },
      ],
    });
    expect(screen.getByRole('log', { name: 'Messages' })).toBe(region);
    expect(bot.hasAttribute('aria-busy')).toBe(false);
    expect({ ...bot.dataset }).toEqual({ stopped: 'true' });
  });

  it('grows an entry by appending to its one text node', () => {
    const log = createLog({ label: 'Messages', entries });
    render(() => log.element);
    const entry = log.get('m2') ;
    const text = entry.firstChild;
    expect(log.appendText('m2', ' harder')).toBe(true);
    expect(log.appendText('nope', 'x')).toBe(false);
    log.update({
      label: 'Messages',
      entries: [entries[0] , { ...entries[1] , text: 'Thinking harder!' }],
    });
    expect(log.get('m2')).toBe(entry);
    expect(entry.childNodes).toHaveLength(1);
    expect(entry.firstChild).toBe(text);
    expect(entry.textContent).toBe('Thinking harder!');
  });

  it('stays at the bottom while growing, and still when the reader scrolled up', () => {
    const log = createLog({ label: 'Messages', entries });
    render(() => log.element);
    let height = 300;
    fakeScroll(log.element, 100, () => height);
    log.scrollToBottom();
    expect(log.isAtBottom()).toBe(true);
    height = 360;
    log.appendText('m2', ' more');
    expect(log.element.scrollTop).toBe(360);
    log.element.scrollTop = 50;
    height = 420;
    log.update({ label: 'Messages', entries: [...entries, { key: 'm3', text: 'New' }] });
    log.appendText('m3', ' text');
    expect(log.element.scrollTop).toBe(50);
    expect(log.isAtBottom()).toBe(false);
  });

  it('replaces the whole set of entries without leaving nodes or listeners behind', () => {
    const log = createLog({ label: 'Messages', entries });
    render(() => log.element);
    const other             = [{ key: 'x1', text: 'Other conversation' }];
    log.update({ label: 'Messages', entries: other });
    expect(log.element.textContent).toBe('Other conversation');
    expect(log.get('m1')).toBeUndefined();
    expectStable(log.element, (i) => {
      log.update({ label: 'Messages', entries: i % 2 === 0 ? other : entries });
      log.update({ label: 'Messages', entries });
      log.appendText('m2', '');
    });
    expect(log.element.children).toHaveLength(2);
  });
});

describe('createSplitLayout', () => {
  it('lays out landmarks, keeps slot content in place and drops to one pane', () => {
    const field = el('input', { attrs: { 'aria-label': 'Draft' } });
    const side = el('p', null, 'List');
    const props = {
      header: 'Inbox',
      side,
      sideLabel: 'Conversations',
      main: field,
      footer: 'Ready',
    };
    const layout = createSplitLayout(props);
    render(() => layout.element);
    expect(screen.getByRole('navigation', { name: 'Conversations' }).textContent).toBe('List');
    expect(screen.getByRole('main').contains(field)).toBe(true);
    field.focus();
    expectStable(layout.element, () => layout.update(props));
    expect(document.activeElement).toBe(field);
    layout.update({ main: field });
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(layout.element.textContent).toBe('');
    expect(document.activeElement).toBe(field);
  });
});
