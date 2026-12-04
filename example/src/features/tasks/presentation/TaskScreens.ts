import { AppFailure, type SessionHandle } from '@vanilla-web-starter/core';
import { keyedList, setChildren, type DomChild, type Scope } from '@vanilla-web-starter/dom';
import {
  ActionGroup,
  BodyCopy,
  ContentCard,
  PageSurface,
  SecondaryAction,
  Section,
  SectionHeading,
  StatusBadge,
  createActionButton,
  createActionTile,
  createAsyncContent,
  createNoteInput,
} from '@vanilla-web-starter/ui';
import { failureMessage, Strings } from '../../../l10n/strings';
import type { TaskRepository, TaskResource } from '../domain/task';

function TaskStatus(resource: TaskResource): HTMLSpanElement {
  const completed = resource.task?.completed ?? false;
  const label = resource.pending ? Strings.pending : completed ? Strings.completed : Strings.open;
  return StatusBadge({ label, highlighted: completed });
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
    if (tasks.length > 0) rows.update(tasks);
    asyncView.update({
      loadingLabel: Strings.loading,
      emptyLabel: Strings.empty,
      retryLabel: Strings.retry,
      loading: data?.loading ?? true,
      errorMessage: data?.failure ? failureMessage(data.failure) : undefined,
      onRetry: refresh,
      content: tasks.length === 0 ? null : listSection,
    });
  };

  if (repository) {
    scope.subscribe((fn) => repository.watchList(fn), renderState);
  }
  renderState();

  return PageSurface({
    title: Strings.tasks,
    children: [
      SectionHeading({
        title: Strings.taskHeading,
        eyebrow: Strings.workspace,
        description: Strings.taskSubtitle,
      }),
      actions,
      SecondaryAction({ label: Strings.refresh, onPress: refresh }),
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

  const statusSlot = Section({ children: null });
  const headingSlot = Section({ children: null });
  const settledCard = ContentCard({ children: '' });
  const noteInput = createNoteInput({
    value: note,
    onChange: (next) => {
      if (next === note) return;
      note = next;
      syncForm();
    },
    label: Strings.note,
    hint: Strings.noteHint,
  });
  const submitButton = createActionButton({
    label: Strings.complete,
    pendingLabel: Strings.saving,
  });
  const demoActions =
    rejectNext || loseNext
      ? ActionGroup({
          children: [
            rejectNext ? SecondaryAction({ label: Strings.rejectNext, onPress: rejectNext }) : null,
            loseNext ? SecondaryAction({ label: Strings.loseNext, onPress: loseNext }) : null,
          ],
        })
      : null;

  const formBody = Section({ children: null });
  const formRoot = Section({ children: [statusSlot, headingSlot, formBody] });
  let showingSettled: boolean | null = null;

  const syncForm = () => {
    const resource = currentResource;
    if (!resource?.task) return;
    const task = resource.task;
    const settled = task.completed && !resource.pending && !resource.needsRetry;
    const canSubmit = note.trim() !== '' || resource.needsRetry;

    setChildren(statusSlot, TaskStatus(resource));
    setChildren(headingSlot, SectionHeading({ title: task.title }));

    if (settled) {
      setChildren(settledCard, Section({ children: BodyCopy({ children: task.note }) }));
      if (showingSettled !== true) {
        showingSettled = true;
        setChildren(formBody, settledCard);
      }
      return;
    }

    noteInput.update({
      value: note,
      onChange: (next) => {
        if (next === note) return;
        note = next;
        syncForm();
      },
      label: Strings.note,
      hint: Strings.noteHint,
      readOnly: resource.pending || resource.needsRetry,
    });
    submitButton.update({
      label: resource.needsRetry ? Strings.retryCompletion : Strings.complete,
      pendingLabel: Strings.saving,
      pending: resource.pending,
      onPress: canSubmit ? () => void submit() : undefined,
    });
    if (showingSettled !== false) {
      showingSettled = false;
      setChildren(formBody, noteInput.element, submitButton.element, demoActions);
    }
  };

  const asyncView = createAsyncContent({
    loadingLabel: Strings.loading,
    emptyLabel: Strings.empty,
    retryLabel: Strings.retry,
    loading: true,
    onRetry: refresh,
  });

  const renderState = () => {
    const raw = repository ? repository.snapshot(taskId) : null;
    currentResource = raw?.sessionKey === session.key ? raw : null;
    if (currentResource?.task) syncForm();
    asyncView.update({
      loadingLabel: Strings.loading,
      emptyLabel: Strings.empty,
      retryLabel: Strings.retry,
      loading: currentResource?.loading ?? true,
      errorMessage: currentResource?.failure ? failureMessage(currentResource.failure) : undefined,
      onRetry: refresh,
      content: currentResource?.task ? formRoot : null,
    });
  };

  if (repository) {
    scope.subscribe((fn) => repository.watch(taskId, fn), renderState);
  }
  renderState();

  return PageSurface({
    title: Strings.taskDetail,
    children: [
      actions,
      SecondaryAction({ label: Strings.refresh, onPress: refresh }),
      asyncView.element,
    ],
  });
}
