import { el, keyedList, setAttr } from '../../dom/src/index.mjs';
import { isComposingKey, isPrimaryModifier } from './keys.mjs';

const sameCell = (a, b) =>
  a?.rowKey === b?.rowKey && a?.columnKey === b?.columnKey;
const clamp = (index, length) => Math.max(0, Math.min(length - 1, index));

/**
 * An ARIA grid with one active cell and in-cell editing. The grid is a single Tab stop; arrows,
 * Home and End move the active cell. Enter, F2 or a typed character opens the editor; Enter and
 * Tab commit, Escape cancels. All listeners are on the table itself, none per cell. Every row is
 * in the document: there is no windowing.
 */
export function createGrid(initial) {
  let props = initial;
  let columns                        = [];
  let rowKeys           = [];
  let active                  = null;
  let ready = false;
  let editor                          = null;
  /** What the edited cell shows again once the editor closes. */
  let restoreText = '';
  let restoreChanged = false;
  let composing = false;
  const refs = new WeakMap                   ();

  const headerRow = el('tr', { role: 'row', attrs: { 'aria-rowindex': 1 } });
  const body = el('tbody');
  const table = el(
    'table',
    {
      role: 'grid',
      className: 'ui-grid',
      on: {
        keydown: onKeydown,
        // The click moves focus by hand, so a refused commit can keep it in the editor.
        mousedown: (event) => {
          if (event.target !== editor && cellFrom(event.target)) event.preventDefault();
        },
        click: (event) => {
          activate(event.target);
        },
        dblclick: (event) => {
          if (cellFrom(event.target) === cellOf(active)) startEditing();
        },
        focusin: (event) => {
          const cell = cellFrom(event.target);
          if (!cell || event.target !== cell) return;
          if (editor) editor.focus();
          else select(refs.get(cell) ?? null);
        },
        input: () => {
          if (editor) setAttr(editor, 'aria-invalid', undefined);
        },
        compositionstart: () => {
          composing = true;
        },
        compositionend: () => {
          composing = false;
        },
      },
    },
    el('thead', null, headerRow),
    body,
  );
  const page = table.ownerDocument;

  const rows = keyedList                   (
    body,
    (entry) => entry.row.key,
    (entry) => {
      const rowKey = entry.row.key;
      const cells = new Map                              ();
      const tr = el('tr', { role: 'row' });
      columns.forEach((column, index) => {
        const cell = el('td', {
          role: 'gridcell',
          tabIndex: -1,
          attrs: { 'aria-colindex': index + 1, 'aria-selected': false },
        });
        refs.set(cell, { rowKey, columnKey: column.key });
        cells.set(column.key, cell);
        tr.appendChild(cell);
      });
      const update = ({ row, index }) => {
        setAttr(tr, 'aria-rowindex', index + 2);
        for (const column of columns) {
          const cell = cells.get(column.key) ;
          setAttr(cell, 'aria-readonly', column.readOnly ? 'true' : undefined);
          setAttr(cell, 'data-align', column.align === 'end' ? 'end' : undefined);
          writeCell(cell, row.cells[column.key] ?? '');
        }
      };
      update(entry);
      return { element: tr, cells, update };
    },
  );

  function writeCell(cell, text) {
    if (editor && editor.parentNode === cell) {
      restoreText = text;
      restoreChanged = true;
    } else if (cell.textContent !== text) {
      cell.textContent = text;
    }
  }

  function cellOf(ref) {
    return ref ? rows.get(ref.rowKey)?.cells.get(ref.columnKey) : undefined;
  }

  function cellFrom(target) {
    const cell = target instanceof Element ? target.closest('td') : null;
    return cell && refs.has(cell) ? cell : null;
  }

  function select(next) {
    const previous = cellOf(active);
    if (previous) {
      previous.tabIndex = -1;
      setAttr(previous, 'aria-selected', false);
    }
    const changed = !sameCell(active, next);
    active = next;
    const cell = cellOf(next);
    if (cell) {
      cell.tabIndex = 0;
      setAttr(cell, 'aria-selected', true);
    }
    if (changed && next && ready) props.onActiveChange?.(next);
  }

  function focus() {
    (editor ?? cellOf(active))?.focus();
  }

  function position() {
    return {
      row: active ? rowKeys.indexOf(active.rowKey) : 0,
      column: columns.findIndex((column) => column.key === active?.columnKey),
    };
  }

  function moveTo(row, column) {
    const rowKey = rowKeys[clamp(row, rowKeys.length)];
    const columnKey = columns[clamp(column, columns.length)]?.key;
    if (rowKey === undefined || columnKey === undefined) return;
    select({ rowKey, columnKey });
    focus();
  }

  function activate(target) {
    const cell = cellFrom(target);
    if (!cell || target === editor) return;
    const next = refs.get(cell) ?? null;
    if (!sameCell(active, next)) {
      if (!commit()) return;
      select(next);
    }
    focus();
  }

  /** Opens the editor on the active cell. `typed` replaces the value; otherwise it is edited. */
  function startEditing(typed) {
    const cell = cellOf(active);
    const column = columns.find((candidate) => candidate.key === active?.columnKey);
    if (!active || !cell || editor || !column?.editable || column.readOnly) return;
    restoreText = cell.textContent ?? '';
    const value = typed ?? props.editText?.(active) ?? restoreText;
    composing = false;
    editor = el('input', {
      type: 'text',
      className: 'ui-grid-editor',
      value,
      autoComplete: 'off',
      spellCheck: false,
      attrs: { 'aria-label': props.editorLabel(active) },
    });
    cell.replaceChildren(editor);
    editor.focus();
    editor.setSelectionRange(value.length, value.length);
  }

  function stopEditing() {
    const cell = editor?.parentElement;
    editor = null;
    composing = false;
    if (cell) cell.textContent = restoreText;
  }

  /** Returns true when no editor remains open. */
  function commit() {
    const input = editor;
    if (!input || !active) return true;
    restoreChanged = false;
    const verdict = props.onCommit?.(active, input.value);
    if (editor !== input) return true;
    if (verdict === false || typeof verdict === 'string') {
      setAttr(input, 'aria-invalid', 'true');
      setAttr(input, 'title', typeof verdict === 'string' ? verdict : undefined);
      return false;
    }
    if (!restoreChanged) restoreText = input.value;
    stopEditing();
    return true;
  }

  function editingKey(event) {
    // Keys that belong to an input method, including the Enter that confirms it, are not ours.
    if (composing || isComposingKey(event)) return;
    const { row, column } = position();
    if (event.key === 'Escape') {
      event.preventDefault();
      stopEditing();
      focus();
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (!commit()) return;
      if (event.key === 'Enter') moveTo(row + 1, column);
      else moveTo(row, column + (event.shiftKey ? -1 : 1));
    }
  }

  function navigationKey(event) {
    const { row, column } = position();
    const { key } = event;
    const modified = event.ctrlKey || event.metaKey || event.altKey;
    if (key === 'Home' || key === 'End') {
      const whole = isPrimaryModifier(event);
      if (event.altKey || event.shiftKey || (modified && !whole)) return;
      event.preventDefault();
      const last = key === 'End';
      moveTo(whole ? (last ? rowKeys.length - 1 : 0) : row, last ? columns.length - 1 : 0);
    } else if (key.startsWith('Arrow')) {
      if (modified || event.shiftKey) return;
      event.preventDefault();
      if (key === 'ArrowUp') moveTo(row - 1, column);
      else if (key === 'ArrowDown') moveTo(row + 1, column);
      else moveTo(row, column + (key === 'ArrowLeft' ? -1 : 1));
    } else if (key === 'Enter' || key === 'F2') {
      if (modified) return;
      event.preventDefault();
      startEditing();
    } else if (isComposingKey(event) || key === 'Process' || key === 'Dead') {
      // Let the input method deliver its text into a new, empty editor.
      startEditing('');
    } else if ([...key].length === 1 && (!modified || event.getModifierState('AltGraph'))) {
      startEditing(key);
      if (editor) event.preventDefault();
    }
  }

  function onKeydown(event) {
    if (event.defaultPrevented) return;
    if (editor) {
      if (event.target === editor) editingKey(event);
    } else if (active && cellFrom(event.target)) {
      if (props.onKey?.(event, active) === true || event.defaultPrevented) return;
      navigationKey(event);
    }
  }

  function update(next) {
    const hadFocus = table.contains(page.activeElement);
    props = next;
    setAttr(table, 'aria-label', next.label);
    setAttr(table, 'aria-rowcount', next.rows.length + 1);
    setAttr(table, 'aria-colcount', next.columns.length);
    const sameColumns =
      columns.length === next.columns.length &&
      columns.every((column, index) => column.key === next.columns[index]?.key);
    columns = next.columns;
    if (!sameColumns) {
      // A different set of columns is a different table: build the rows again.
      rows.update([]);
      headerRow.replaceChildren(
        ...columns.map((_, index) =>
          el('th', { role: 'columnheader', scope: 'col', attrs: { 'aria-colindex': index + 1 } }),
        ),
      );
    }
    columns.forEach((column, index) => {
      const heading = headerRow.children[index] ;
      if (heading.textContent !== column.label) heading.textContent = column.label;
      setAttr(heading, 'data-align', column.align === 'end' ? 'end' : undefined);
    });
    rowKeys = next.rows.map((row) => row.key);
    rows.update(next.rows.map((row, index) => ({ row, index })));
    if (editor && !editor.isConnected) stopEditing();
    const first =
      rowKeys[0] !== undefined && columns[0]
        ? { rowKey: rowKeys[0], columnKey: columns[0].key }
        : null;
    select(cellOf(active) ? active : first);
    // Keep focus in the grid when the focused cell was moved or removed.
    if (hadFocus && !table.contains(page.activeElement)) focus();
  }

  update(initial);
  ready = true;
  return {
    element: table,
    update,
    focus,
    getActive: () => active,
    setCell(rowKey, columnKey, text) {
      const cell = cellOf({ rowKey, columnKey });
      if (cell) writeCell(cell, text);
    },
    setActive(rowKey, columnKey) {
      const next = { rowKey, columnKey };
      const hadFocus = table.contains(page.activeElement);
      if (!cellOf(next) || (!sameCell(active, next) && !commit())) return;
      select(next);
      if (hadFocus) focus();
    },
  };
}
