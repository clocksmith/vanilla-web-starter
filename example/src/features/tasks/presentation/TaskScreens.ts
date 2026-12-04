import { AppFailure, type SessionHandle } from '@vanilla-web-starter/core';
import { keyedList, setChildren, type DomChild, type Scope } from '@vanilla-web-starter/dom';
import {
  ActionGroup,
  BodyCopy,
  ContentCard,
  PageSurface,
  Section,
  SectionHeading,
  StatusBadge,
  createActionButton,
  createActionTile,
  createAsyncContent,
  createNoteInput,
  createSecondaryAction,
  createSectionHeading,
  createStatusBadge,
} from '@vanilla-web-starter/ui';
import { failureMessage, Strings } from '../../../l10n/strings';
import type { TaskRepository, TaskResource } from '../domain/task';

function TaskStatus(resource: TaskResource): HTMLSpanElement {
  return StatusBadge(taskStatusProps(resource));
}

function taskStatusProps(resource: TaskResource): { label: string; highlighted: boolean } {
  const completed = resource.task?.completed ?? false;
  return {
    label: resource.pending ? Strings.pending : completed ? Strings.completed : Strings.open,
    highlighted: completed,
  };
}

export function createTaskListScreen(
  scope: Scope,
  {
    session,
    repository,
    actions,
    openTask,
  }: {
    readonly session: SessionHandle;
    readonly repository: TaskRepository | null;
    readonly actions: DomChild;
    readonly openTask: (id: string) => void;
  },
): HTMLDivElement {
  const refresh = () => void repository?.refreshList().catch(() => {});
  const listSection = Section({ children: null });
  const rows = keyedList<TaskResource>(
    listSection,
    (resource) => resource.task!.id,
    (resource) => {
      const tile = createActionTile({
        title: resource.task!.title,
        highlighted: resource.task!.completed,
        status: TaskStatus(resource),
        onPress: () => openTask(resource.task!.id),
      });
      return {
        element: tile.element,
        update(next) {
          tile.update({
            title: next.task!.title,
            highlighted: next.task!.completed,
            status: TaskStatus(next),
            onPress: () => openTask(next.task!.id),
          });
        },
      };
    },
  );
  scope.onCleanup(() => rows.dispose());

  const refreshButton = createSecondaryAction({ label: Strings.refresh, onPress: refresh });
  const asyncView = createAsyncContent({
    loadingLabel: Strings.loading,
    emptyLabel: Strings.empty,
    retryLabel: Strings.retry,
    loading: true,
    onRetry: refresh,
  });

  const renderState = () => {
    const raw = repository ? repository.listSnapshot() : null;
    const data = raw?.sessionKey === session.key ? raw : null;
    const tasks = data?.tasks.filter((resource) => resource.task) ?? [];
    const listLoading = data ? data.loading || (!data.loaded && !data.failure) : true;
    rows.update(tasks);
    refreshButton.update({
      label: Strings.refresh,
      onPress: repository && !listLoading ? refresh : undefined,
    });
    asyncView.update({
      loadingLabel: Strings.loading,
      emptyLabel: Strings.empty,
      retryLabel: Strings.retry,
      loading: listLoading,
      errorMessage: data?.failure ? failureMessage(data.failure) : undefined,
      onRetry: refresh,
      content: tasks.length === 0 ? null : listSection,
    });
  };

  if (repository) {
    let rendered = false;
    scope.subscribe(
      (fn) => repository.watchList(fn),
      () => {
        rendered = true;
        renderState();
      },
    );
    if (!rendered) renderState();
  } else {
    renderState();
  }

  return PageSurface({
    title: Strings.tasks,
    children: [
      SectionHeading({
        title: Strings.taskHeading,
        eyebrow: Strings.workspace,
        description: Strings.taskSubtitle,
      }),
      actions,
      refreshButton.element,
      asyncView.element,
    ],
  });
}

export function createTaskDetailScreen(
  scope: Scope,
  {
    session,
    repository,
    taskId,
    actions,
    rejectNext,
    loseNext,
  }: {
    readonly session: SessionHandle;
    readonly repository: TaskRepository | null;
    readonly taskId: string;
    readonly actions: DomChild;
    /** Optional demo controls; omitted in a real app. */
    readonly rejectNext?: () => void;
    readonly loseNext?: () => void;
  },
): HTMLDivElement {
  const refresh = () => void repository?.refresh(taskId).catch(() => {});

  // The draft is local to this screen instance. An account switch disposes this scope and creates
  // a fresh screen, so a draft can never follow the user into another account.
  let note = '';
  let currentResource: TaskResource | null = null;

  async function submit() {
    if (!repository || !session.isActive || !currentResource) return;
    try {
      if (currentResource.needsRetry) await repository.retryCompletion(taskId);
      else await repository.complete(taskId, note);
    } catch (error) {
      // Repository state owns recovery; the form retains its draft.
      if (!(error instanceof AppFailure)) throw error;
    }
  }

  const statusBadge = createStatusBadge({ label: '', highlighted: false });
  const heading = createSectionHeading({ title: '' });
  const settledBody = BodyCopy({ children: '' });
  const settledCard = ContentCard({ children: settledBody });
  const settledConflict = BodyCopy({ children: '', tone: 'error', live: true });
  const handleNoteChange = (next: string) => {
    if (next === note) return;
    note = next;
    syncForm();
  };
  const noteInput = createNoteInput({
    value: note,
    onChange: handleNoteChange,
    label: Strings.note,
    hint: Strings.noteHint,
  });
  const submitButton = createActionButton({
    label: Strings.complete,
    pendingLabel: Strings.saving,
  });
  const rejectButton = rejectNext
    ? createSecondaryAction({ label: Strings.rejectNext, onPress: rejectNext })
    : null;
  const loseButton = loseNext
    ? createSecondaryAction({ label: Strings.loseNext, onPress: loseNext })
    : null;
  const demoActions =
    rejectButton || loseButton
      ? ActionGroup({
          children: [rejectButton?.element ?? null, loseButton?.element ?? null],
        })
      : null;

  const formBody = Section({ children: null });
  const formRoot = Section({ children: [statusBadge.element, heading.element, formBody] });
  let showingSettled: boolean | null = null;

  const syncForm = () => {
    const resource = currentResource;
    if (!resource?.task) return;
    const task = resource.task;
    const locked = resource.pending || resource.needsRetry;
    const displayedNote = locked ? (resource.pendingNote ?? note) : note;
    const settled = task.completed && !resource.pending && !resource.needsRetry;
    const canSubmit = displayedNote.trim() !== '' || resource.needsRetry;

    statusBadge.update(taskStatusProps(resource));
    heading.update({ title: task.title });

    if (settled) {
      settledBody.textContent = task.note;
      settledConflict.textContent = resource.failure ? failureMessage(resource.failure) : '';
      setChildren(formBody, settledCard, resource.failure ? settledConflict : null);
      showingSettled = true;
      return;
    }

    noteInput.update({
      value: displayedNote,
      onChange: handleNoteChange,
      label: Strings.note,
      hint: Strings.noteHint,
      readOnly: locked,
      errorMessage: resource.failure ? failureMessage(resource.failure) : undefined,
    });
    submitButton.update({
      label: resource.needsRetry ? Strings.retryCompletion : Strings.complete,
      pendingLabel: Strings.saving,
      pending: resource.pending,
      onPress: canSubmit ? () => void submit() : undefined,
    });
    rejectButton?.update({
      label: Strings.rejectNext,
      onPress: resource.pending ? undefined : rejectNext,
    });
    loseButton?.update({
      label: Strings.loseNext,
      onPress: resource.pending ? undefined : loseNext,
    });
    if (showingSettled !== false) {
      showingSettled = false;
      setChildren(formBody, noteInput.element, submitButton.element, demoActions);
    }
  };

  const refreshButton = createSecondaryAction({ label: Strings.refresh, onPress: refresh });
  const asyncView = createAsyncContent({
    loadingLabel: Strings.detailLoading,
    emptyLabel: Strings.detailEmpty,
    retryLabel: Strings.retry,
    loading: true,
    onRetry: refresh,
  });

  const renderState = () => {
    const raw = repository ? repository.snapshot(taskId) : null;
    currentResource = raw?.sessionKey === session.key ? raw : null;
    const detailLoading = currentResource
      ? currentResource.loading || (!currentResource.task && !currentResource.readFailure)
      : true;
    if (currentResource?.task) syncForm();
    refreshButton.update({
      label: Strings.refresh,
      onPress: repository && !detailLoading ? refresh : undefined,
    });
    asyncView.update({
      loadingLabel: Strings.detailLoading,
      emptyLabel: Strings.detailEmpty,
      retryLabel: Strings.retry,
      loading: detailLoading,
      errorMessage: currentResource?.readFailure
        ? failureMessage(currentResource.readFailure)
        : undefined,
      onRetry: refresh,
      content: currentResource?.task ? formRoot : null,
    });
  };

  if (repository) {
    let rendered = false;
    scope.subscribe(
      (fn) => repository.watch(taskId, fn),
      () => {
        rendered = true;
        renderState();
      },
    );
    if (!rendered) renderState();
  } else {
    renderState();
  }

  return PageSurface({
    title: Strings.taskDetail,
    children: [actions, refreshButton.element, asyncView.element],
  });
}
