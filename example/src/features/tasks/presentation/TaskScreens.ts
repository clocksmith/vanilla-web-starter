import { AppFailure, type SessionHandle } from '@vanilla-web-starter/core';
import {
  keyedList,
  setChildren,
  shallowEqual,
  type DomChild,
  type Readable,
  type Scope,
} from '@vanilla-web-starter/dom';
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
import type { TaskListResource, TaskRepository, TaskResource } from '../domain/task';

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

  // The list as this session may see it. Watching also starts the first load.
  const list: Readable<TaskListResource | null> = {
    get: () => {
      const raw = repository?.listSnapshot();
      return raw?.sessionKey === session.key ? raw : null;
    },
    subscribe: (onChange) => repository?.watchList(onChange) ?? (() => {}),
  };
  const visibleTasks = (data: TaskListResource | null) =>
    data?.tasks.filter((resource) => resource.task) ?? [];
  const isLoading = (data: TaskListResource | null) =>
    data ? data.loading || (!data.loaded && !data.failure) : true;

  // Each view binds the slice it shows. Adding a view that reads the list means adding a bind
  // here, not finding and extending a shared render function.
  scope.bind(list, visibleTasks, (tasks) => rows.update(tasks), shallowEqual);
  scope.bind(list, isLoading, (loading) => {
    refreshButton.update({
      label: Strings.refresh,
      onPress: repository && !loading ? refresh : undefined,
    });
  });
  scope.bind(
    list,
    (data) => ({
      loading: isLoading(data),
      failure: data?.failure,
      hasTasks: visibleTasks(data).length > 0,
    }),
    ({ loading, failure, hasTasks }) => {
      asyncView.update({
        loadingLabel: Strings.loading,
        emptyLabel: Strings.empty,
        retryLabel: Strings.retry,
        loading,
        errorMessage: failure ? failureMessage(failure) : undefined,
        onRetry: refresh,
        content: hasTasks ? listSection : null,
      });
    },
    shallowEqual,
  );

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

  // The detail form is one unit whose parts depend on each other and on the local draft, so it
  // binds the whole resource and lays itself out in `renderState`.
  const detail: Readable<TaskResource | null> = {
    get: () => repository?.snapshot(taskId) ?? null,
    subscribe: (onChange) => repository?.watch(taskId, onChange) ?? (() => {}),
  };
  scope.bind(detail, (resource) => resource, renderState);

  return PageSurface({
    title: Strings.taskDetail,
    children: [actions, refreshButton.element, asyncView.element],
  });
}
