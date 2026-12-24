/** Runtime shape checked at storage and transport boundaries. */
export function isTask(task) {
  return Boolean(
    task &&
    typeof task.id === 'string' &&
    typeof task.title === 'string' &&
    Number.isSafeInteger(task.revision) &&
    task.revision >= 0 &&
    typeof task.versionToken === 'string' &&
    task.versionToken.length > 0 &&
    typeof task.completed === 'boolean' &&
    typeof task.note === 'string',
  );
}

/**
 * A 2xx completion is not an authoritative acknowledgement unless it confirms this exact
 * operation's postcondition. Compare with the original revision, not a newer cached read,
 * so replaying a genuine committed response is still valid.
 */
export function isCompletion(task, id, { note, etag, originalRevision }) {
  return (
    isTask(task) &&
    task.id === id &&
    task.completed &&
    task.note === note &&
    task.versionToken !== etag &&
    (originalRevision === undefined || task.revision > originalRevision)
  );
}

export function completeTask(task, note, server = {}) {
  return {
    ...task,
    revision: server.revision ?? task.revision,
    versionToken: server.versionToken ?? task.versionToken,
    completed: true,
    note,
  };
}

/**
 * What presentation may ask of task storage. A watcher is told when state may have changed and
 * then reads a snapshot; a snapshot is the same object until the state it describes changes.
 */
