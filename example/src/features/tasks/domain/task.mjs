/** Runtime shape checked at storage and transport boundaries. */
export function isTask(task) {
  return Boolean(
    task &&
    typeof task.id === 'string' &&
    typeof task.title === 'string' &&
    Number.isSafeInteger(task.revision) &&
    task.revision >= 0 &&
    typeof task.versionToken === 'string' &&
    typeof task.completed === 'boolean' &&
    typeof task.note === 'string',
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
