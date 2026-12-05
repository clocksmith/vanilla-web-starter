// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { cleanup, render } from '@vanilla-web-starter/dom/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGrid, type GridColumn, type GridProps, type GridRow } from '../src/index.js';

const columns: GridColumn[] = [
  { key: 'name', label: 'Name', readOnly: true },
  { key: 'qty', label: 'Qty', editable: true, align: 'end' },
  { key: 'note', label: 'Note', editable: true },
];

const makeRows = (count = 3): GridRow[] =>
  Array.from({ length: count }, (_, i) => ({
    key: `r${i + 1}`,
    cells: { name: `Item ${i + 1}`, qty: String(i + 1), note: '' },
  }));

function setup(overrides: Partial<GridProps> = {}) {
  const props: GridProps = {
    label: 'Stock',
    columns,
    rows: makeRows(),
    editorLabel: (cell) => `Edit ${cell.columnKey} of ${cell.rowKey}`,
    ...overrides,
  };
  const grid = createGrid(props);
  render(() => grid.element);
  const cell = (rowKey: string, columnKey: string) => {
    const row = grid.element.querySelectorAll('tbody tr')[Number(rowKey.slice(1)) - 1]!;
    return row.children[columns.findIndex((c) => c.key === columnKey)] as HTMLElement;
  };
  const selected = () => screen.getAllByRole('gridcell', { selected: true });
  return { grid, props, cell, selected };
}

beforeEach(() => {
  Object.defineProperty(window.navigator, 'platform', { value: 'Linux', configurable: true });
});
afterEach(cleanup);

describe('createGrid', () => {
  it('exposes grid roles, counts, indexes and read-only cells', () => {
    const { cell } = setup();
    const grid = screen.getByRole('grid', { name: 'Stock' });
    expect(grid.getAttribute('aria-rowcount')).toBe('4');
    expect(grid.getAttribute('aria-colcount')).toBe('3');
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Name',
      'Qty',
      'Note',
    ]);
    const rows = screen.getAllByRole('row');
    expect(rows.map((row) => row.getAttribute('aria-rowindex'))).toEqual(['1', '2', '3', '4']);
    expect(within(rows[2]!).getByRole('gridcell', { name: 'Item 2' })).toBe(cell('r2', 'name'));
    expect(cell('r2', 'qty').getAttribute('aria-colindex')).toBe('2');
    expect(cell('r2', 'name').getAttribute('aria-readonly')).toBe('true');
    expect(cell('r2', 'qty').hasAttribute('aria-readonly')).toBe(false);
  });

  it('is one Tab stop with a single selected cell', async () => {
    const { cell, selected } = setup();
    expect(selected()).toEqual([cell('r1', 'name')]);
    expect(tabStops()).toEqual([cell('r1', 'name')]);
    await userEvent.tab();
    expect(document.activeElement).toBe(cell('r1', 'name'));
    await userEvent.tab();
    expect(document.activeElement).toBe(document.body);
  });

  it('moves with arrows, Home, End and the primary modifier, and reports the change', async () => {
    const onActiveChange = vi.fn();
    const { grid, cell, selected } = setup({ onActiveChange });
    expect(onActiveChange).not.toHaveBeenCalled();
    grid.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowRight}');
    expect(selected()).toEqual([cell('r2', 'qty')]);
    expect(document.activeElement).toBe(cell('r2', 'qty'));
    expect(onActiveChange).toHaveBeenLastCalledWith({ rowKey: 'r2', columnKey: 'qty' });
    await userEvent.keyboard('{End}');
    expect(grid.getActive()).toEqual({ rowKey: 'r2', columnKey: 'note' });
    await userEvent.keyboard('{Home}{ArrowLeft}{ArrowUp}{ArrowUp}');
    expect(grid.getActive()).toEqual({ rowKey: 'r1', columnKey: 'name' });
    await userEvent.keyboard('{Control>}{End}{/Control}');
    expect(grid.getActive()).toEqual({ rowKey: 'r3', columnKey: 'note' });
    await userEvent.keyboard('{ArrowDown}{Control>}{Home}{/Control}');
    expect(selected()).toEqual([cell('r1', 'name')]);
    expect(tabStops()).toEqual([cell('r1', 'name')]);
  });

  it('activates a cell on click', async () => {
    const { cell, selected } = setup();
    await userEvent.click(cell('r3', 'qty'));
    expect(selected()).toEqual([cell('r3', 'qty')]);
    expect(document.activeElement).toBe(cell('r3', 'qty'));
  });

  it('edits with Enter, commits with Enter and moves down', async () => {
    const onCommit = vi.fn();
    const { grid, cell } = setup({ onCommit, editText: () => '=1' });
    await userEvent.click(cell('r1', 'qty'));
    await userEvent.keyboard('{Enter}');
    const editor = screen.getByRole<HTMLInputElement>('textbox', { name: 'Edit qty of r1' });
    expect(document.activeElement).toBe(editor);
    expect(editor.value).toBe('=1');
    await userEvent.keyboard('2{Enter}');
    expect(onCommit).toHaveBeenCalledWith({ rowKey: 'r1', columnKey: 'qty' }, '=12');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(cell('r1', 'qty').textContent).toBe('=12');
    expect(grid.getActive()).toEqual({ rowKey: 'r2', columnKey: 'qty' });
    expect(document.activeElement).toBe(cell('r2', 'qty'));
  });

  it('starts editing on F2 and on a typed character, which replaces the value', async () => {
    const { cell } = setup();
    await userEvent.click(cell('r2', 'qty'));
    await userEvent.keyboard('{F2}');
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('2');
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('75');
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('75');
  });

  it('commits with Tab and Shift+Tab and moves sideways', async () => {
    const onCommit = vi.fn();
    const { grid, cell } = setup({ onCommit });
    await userEvent.click(cell('r1', 'qty'));
    await userEvent.keyboard('9{Tab}');
    expect(cell('r1', 'qty').textContent).toBe('9');
    expect(document.activeElement).toBe(cell('r1', 'note'));
    await userEvent.keyboard('x{Shift>}{Tab}{/Shift}');
    expect(onCommit).toHaveBeenLastCalledWith({ rowKey: 'r1', columnKey: 'note' }, 'x');
    expect(grid.getActive()).toEqual({ rowKey: 'r1', columnKey: 'qty' });
  });

  it('cancels with Escape and never edits a read-only or non-editable column', async () => {
    const onCommit = vi.fn();
    const { cell } = setup({ onCommit });
    await userEvent.click(cell('r1', 'qty'));
    await userEvent.keyboard('{Enter}zzz{Escape}');
    expect(cell('r1', 'qty').textContent).toBe('1');
    expect(document.activeElement).toBe(cell('r1', 'qty'));
    await userEvent.click(cell('r1', 'name'));
    await userEvent.keyboard('{Enter}{F2}a');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('keeps the editor open and invalid when the commit is refused', async () => {
    const onCommit = vi.fn((_cell, text: string) =>
      text === 'bad' ? 'Not a number' : text !== 'no',
    );
    const { cell } = setup({ onCommit });
    await userEvent.click(cell('r1', 'qty'));
    await userEvent.keyboard('bad{Enter}');
    const editor = screen.getByRole<HTMLInputElement>('textbox');
    expect(editor.getAttribute('aria-invalid')).toBe('true');
    expect(editor.title).toBe('Not a number');
    expect(document.activeElement).toBe(editor);
    await userEvent.click(cell('r3', 'note'));
    expect(screen.getByRole('textbox')).toBe(editor);
    expect(cell('r1', 'qty').getAttribute('aria-selected')).toBe('true');
    await userEvent.clear(editor);
    expect(editor.hasAttribute('aria-invalid')).toBe(false);
    await userEvent.type(editor, 'no{Tab}');
    expect(editor.getAttribute('aria-invalid')).toBe('true');
    await userEvent.clear(editor);
    await userEvent.type(editor, '5{Enter}');
    expect(cell('r1', 'qty').textContent).toBe('5');
  });

  it('does not commit on the Enter that confirms an input-method composition', async () => {
    const onCommit = vi.fn();
    const { cell } = setup({ onCommit });
    await userEvent.click(cell('r1', 'note'));
    fireEvent.keyDown(cell('r1', 'note'), { key: 'Process', keyCode: 229 });
    const editor = screen.getByRole<HTMLInputElement>('textbox');
    expect(editor.value).toBe('');
    fireEvent.compositionStart(editor);
    fireEvent.keyDown(editor, { key: 'Enter' });
    fireEvent.compositionEnd(editor);
    fireEvent.keyDown(editor, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(editor, { key: 'Enter', keyCode: 229 });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toBe(editor);
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('setCell changes one cell and leaves an open editor alone', async () => {
    const { grid, cell } = setup();
    const untouched = cell('r2', 'note').firstChild;
    grid.setCell('r3', 'qty', '30');
    expect(cell('r3', 'qty').textContent).toBe('30');
    expect(cell('r2', 'note').firstChild).toBe(untouched);
    await userEvent.click(cell('r1', 'qty'));
    await userEvent.keyboard('{Enter}7');
    const editor = screen.getByRole<HTMLInputElement>('textbox');
    grid.setCell('r1', 'qty', '100');
    grid.setCell('r2', 'qty', '200');
    expect(document.activeElement).toBe(editor);
    expect(editor.value).toBe('17');
    expect(cell('r2', 'qty').textContent).toBe('200');
    await userEvent.keyboard('{Escape}');
    expect(cell('r1', 'qty').textContent).toBe('100');
  });

  it('shows what onCommit wrote to the cell rather than the typed text', async () => {
    const { grid, cell } = setup({
      onCommit: (at, text) => grid.setCell(at.rowKey, at.columnKey, `${text}.00`),
    });
    await userEvent.click(cell('r1', 'qty'));
    await userEvent.keyboard('4{Enter}');
    expect(cell('r1', 'qty').textContent).toBe('4.00');
  });

  it('setActive moves the active cell without taking focus from elsewhere', () => {
    const onActiveChange = vi.fn();
    const { grid, cell, selected } = setup({ onActiveChange });
    grid.setActive('r3', 'note');
    expect(selected()).toEqual([cell('r3', 'note')]);
    expect(onActiveChange).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(document.body);
    grid.setActive('r9', 'note');
    expect(grid.getActive()).toEqual({ rowKey: 'r3', columnKey: 'note' });
    grid.focus();
    grid.setActive('r1', 'qty');
    expect(document.activeElement).toBe(cell('r1', 'qty'));
  });

  it('lets onKey take a key before navigation', async () => {
    const onKey = vi.fn((event: KeyboardEvent) => event.key === 'z' && event.ctrlKey);
    const { grid, cell } = setup({ onKey });
    await userEvent.click(cell('r2', 'qty'));
    await userEvent.keyboard('{Control>}z{/Control}');
    expect(onKey).toHaveBeenCalledWith(expect.anything(), { rowKey: 'r2', columnKey: 'qty' });
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.keyboard('{ArrowDown}');
    expect(grid.getActive()).toEqual({ rowKey: 'r3', columnKey: 'qty' });
    onKey.mockClear();
    await userEvent.keyboard('{Enter}z');
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it('replaces and reorders keyed rows, keeping focus and a valid active cell', async () => {
    const { grid, props, cell } = setup();
    const rows = makeRows();
    const focused = cell('r3', 'qty');
    await userEvent.click(focused);
    grid.update({ ...props, rows: [rows[2]!, rows[0]!, rows[1]!] });
    expect(document.activeElement).toBe(focused);
    expect(focused.parentElement!.getAttribute('aria-rowindex')).toBe('2');
    grid.update({ ...props, rows: [{ key: 'n1', cells: { name: 'New', qty: '0' } }] });
    expect(grid.getActive()).toEqual({ rowKey: 'n1', columnKey: 'name' });
    expect(screen.getByRole('grid').getAttribute('aria-rowcount')).toBe('2');
    expect(document.activeElement).toBe(screen.getByRole('gridcell', { name: 'New' }));
    grid.update({ ...props, columns: columns.slice(0, 2), rows });
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    expect(screen.getAllByRole('gridcell', { selected: true })).toHaveLength(1);
  });

  it('adds no nodes or listeners over repeated updates and edits', async () => {
    const { grid, props, cell } = setup();
    const count = () => grid.element.querySelectorAll('*').length;
    await userEvent.click(cell('r1', 'qty'));
    const before = count();
    const listen = vi.spyOn(grid.element, 'addEventListener');
    for (let i = 0; i < 50; i += 1) {
      grid.update({ ...props, rows: makeRows() });
      grid.setCell('r2', 'note', `n${i}`);
      await userEvent.keyboard(`${i}{Enter}{ArrowUp}`);
    }
    expect(count()).toBe(before);
    expect(listen).not.toHaveBeenCalled();
    expect(cell('r1', 'qty').childNodes).toHaveLength(1);
    expect(screen.getAllByRole('gridcell', { selected: true })).toEqual([cell('r1', 'qty')]);
  });
});

function tabStops(): Element[] {
  return Array.from(screen.getByRole('grid').querySelectorAll('[tabindex="0"]'));
}
