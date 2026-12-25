import { createSlot, setChildren } from '../../../packages/dom/src/index.mjs';
import {
  ActionButton,
  ActionGroup,
  BodyCopy,
  ContentCard,
  PageSurface,
  SecondaryAction,
  SectionHeading,
  UiTheme,
  createNoticeHost,
} from '../../../packages/ui/src/index.mjs';
import { branding } from '../design_system/branding.mjs';

import {
  createTaskDetailScreen,
  createTaskListScreen,
} from '../features/tasks/presentation/TaskScreens.mjs';
import { Strings } from '../l10n/strings.mjs';
import { createSessionGate } from './SessionGate.mjs';
import { createDemoAuth, openSessionRepository } from './composition.mjs';

export function createStarterApp(scope, services) {
  const commands = services.auth ?? createDemoAuth(services.coordinator);

  // Create the notice host before SessionGate so an already-ready session never hits TDZ on `notify`.
  const { element: noticeRegion, notify } = createNoticeHost(scope);
  const gate = createSessionGate(scope, services.coordinator.state, {
    signedOut: () => createSignIn(commands, false),
    transitioning: () =>
      PageSurface({
        title: Strings.title,
        children: BodyCopy({ children: Strings.switching, live: true }),
      }),
    failure: () => createSignIn(commands, true),
    ready: (session, sessionScope) =>
      createSessionRoutes(sessionScope, { session, services, commands, notify }),
  });

  scope.subscribe(
    (listener) => services.coordinator.subscribe(listener),
    () => {
      notify('');
      gate.update(services.coordinator.state);
    },
  );

  return UiTheme({
    seedColor: branding.seedColor,
    fontFamily: branding.fontFamily,
    children: [gate.element, noticeRegion],
  });
}

function createSessionRoutes(scope, { session, services, commands, notify }) {
  const repository = openSessionRepository(scope, services, session);
  const slot = createSlot();
  let routeScope = null;

  const simulateCompletion =
    services.simulateNextCompletion ??
    services.memoryServer?.simulateNextCompletion?.bind(services.memoryServer);
  const simulate = async (behavior) => {
    if (!simulateCompletion || !session.isActive) return;
    try {
      await simulateCompletion(session.key.identity, behavior, scope.signal);
      if (!scope.disposed && session.isActive) notify(Strings.failureArmed);
    } catch {
      if (!scope.disposed && session.isActive) notify(Strings.simulationFailed);
    }
  };

  const navigate = (route) => {
    if (scope.disposed) return;
    routeScope?.dispose();
    routeScope = scope.child();
    if (route.name === 'detail') {
      setChildren(
        slot,
        createTaskDetailScreen(routeScope, {
          session,
          repository,
          taskId: route.taskId,
          actions: ActionGroup({
            children: [
              SecondaryAction({ label: Strings.back, onPress: () => navigate({ name: 'list' }) }),
              ...createAccountActions(session, commands),
            ],
          }),
          ...(simulateCompletion
            ? { rejectNext: () => simulate('reject'), loseNext: () => simulate('loseResponse') }
            : {}),
        }),
      );
      return;
    }
    setChildren(
      slot,
      createTaskListScreen(routeScope, {
        session,
        repository,
        actions: ActionGroup({ children: createAccountActions(session, commands) }),
        openTask: (taskId) => navigate({ name: 'detail', taskId }),
      }),
    );
  };

  navigate({ name: 'list' });
  return slot;
}

function createAccountActions(session, commands) {
  return [
    ...commands.choices
      .filter(({ id }) => id !== session.key.identity.accountId)
      .map(({ id, label }) => SecondaryAction({ label, onPress: () => commands.activate(id) })),
    ...(commands.signOut
      ? [SecondaryAction({ label: Strings.signOut, onPress: commands.signOut })]
      : []),
  ];
}

function createSignIn(commands, failed) {
  return PageSurface({
    title: Strings.title,
    children: [
      SectionHeading({ title: Strings.welcome, description: Strings.welcomeDetail }),
      ContentCard({
        children: [
          SectionHeading({ title: Strings.chooseAccount }),
          failed ? BodyCopy({ children: Strings.sessionFailure, tone: 'error', live: true }) : null,
          ActionGroup({
            children: commands.choices.map(({ id, label }) =>
              ActionButton({
                label,
                pendingLabel: Strings.switching,
                onPress: () => commands.activate(id),
              }),
            ),
          }),
        ],
      }),
    ],
  });
}
