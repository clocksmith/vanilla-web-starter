import { describe, it } from 'node:test';
import { expect } from '../../../tool/browser_test_lib.mjs';
import { createHistory } from '../src/index.mjs';

describe('createHistory', () => {
  it('undoes and redoes in order', () => {
    const history = createHistory        ();
    history.record('a');
    history.record('b');
    expect(history.undo()).toBe('b');
    expect(history.undo()).toBe('a');
    expect(history.undo()).toBeUndefined();
    expect(history.canUndo).toBe(false);
    expect(history.redo()).toBe('a');
    expect(history.redo()).toBe('b');
    expect(history.redo()).toBeUndefined();
  });

  it('drops the redo steps when a new step is recorded', () => {
    const history = createHistory        ();
    history.record(1);
    history.record(2);
    history.undo();
    history.record(3);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBe(3);
    expect(history.undo()).toBe(1);
  });

  it('keeps a group of edits as one step', () => {
    const history = createHistory                                                            ();
    history.record([
      { cell: 'a1', before: 1, after: 5 },
      { cell: 'a2', before: 2, after: 6 },
    ]);
    expect(history.undo()).toHaveLength(2);
    expect(history.canUndo).toBe(false);
  });

  it('forgets the oldest step past the limit and clears on request', () => {
    const history = createHistory        ({ limit: 2 });
    history.record(1);
    history.record(2);
    history.record(3);
    expect(history.undo()).toBe(3);
    expect(history.undo()).toBe(2);
    expect(history.undo()).toBeUndefined();
    history.clear();
    expect(history.canRedo).toBe(false);
  });
});
