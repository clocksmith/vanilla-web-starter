/**
 * Undo and redo for committed steps. A step is whatever the app needs to reverse and reapply one
 * user action: a single cell edit, or a group of edits that must undo together. The history only
 * keeps order; applying a step is the caller's job, so saving, selection and focus stay in one
 * place in the app.
 */

export function createHistory   ({ limit = 500 }                              = {}) {
  const done      = [];
  const undone      = [];
  return {
    get canUndo() {
      return done.length > 0;
    },
    get canRedo() {
      return undone.length > 0;
    },
    record(step) {
      done.push(step);
      if (done.length > limit) done.shift();
      undone.length = 0;
    },
    undo() {
      const step = done.pop();
      if (step !== undefined) undone.push(step);
      return step;
    },
    redo() {
      const step = undone.pop();
      if (step !== undefined) done.push(step);
      return step;
    },
    clear() {
      done.length = 0;
      undone.length = 0;
    },
  };
}
