import type { SessionHandle } from '@vanilla-web-starter/core';
import { createSlot, setChildren, type Scope } from '@vanilla-web-starter/dom';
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
  type Notify,
} from '@vanilla-web-starter/ui';
import { branding } from '../design_system/branding';
import type { CompletionBehavior } from '../features/tasks/infrastructure/memoryTaskServer';
import {
  createTaskDetailScreen,
  createTaskListScreen,
} from '../features/tasks/presentation/TaskScreens';
import { Strings } from '../l10n/strings';
import { createSessionGate } from './SessionGate';
import {
  createSessionCommands,
  openSessionRepository,
  type AppServices,
  type SessionCommands,
} from './composition';

type Route = { readonly name: 'list' } | { readonly name: 'detail'; readonly taskId: string };

export function createStarterApp(scope: Scope, services: AppServices): HTMLDivElement {
  const commands = createSessionCommands(services.coordinator);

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

function createSessionRoutes(
  scope: Scope,
  {
    session,
    services,
    commands,
    notify,
  }: {
    readonly session: SessionHandle;
    readonly services: AppServices;
    readonly commands: SessionCommands;
    readonly notify: Notify;
  },
): HTMLDivElement {
  const repository = openSessionRepository(scope, services, session);
  const slot = createSlot();
  let routeScope: Scope | null = null;

  const simulate = (behavior: CompletionBehavior) => {
    if (!services.memoryServer || !session.isActive) return;
    services.memoryServer.simulateNextCompletion(session.key.identity, behavior);
    notify(Strings.failureArmed);
  };

  const navigate = (route: Route) => {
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
          ...(services.memoryServer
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

function createAccountActions(
  session: SessionHandle,
  commands: SessionCommands,
): HTMLButtonElement[] {
  const other = session.key.identity.accountId === 'A' ? 'B' : 'A';
  return [
    SecondaryAction({
      label: other === 'A' ? Strings.accountA : Strings.accountB,
      onPress: () => commands.activate(other),
    }),
    SecondaryAction({ label: Strings.signOut, onPress: commands.signOut }),
  ];
}

function createSignIn(commands: SessionCommands, failed: boolean): HTMLDivElement {
  return PageSurface({
    title: Strings.title,
    children: [
      SectionHeading({ title: Strings.welcome, description: Strings.welcomeDetail }),
      ContentCard({
        children: [
          SectionHeading({ title: Strings.chooseAccount }),
          failed ? BodyCopy({ children: Strings.sessionFailure, tone: 'error', live: true }) : null,
          ActionGroup({
            children: [
              ActionButton({
                label: Strings.accountA,
                pendingLabel: Strings.switching,
                onPress: () => commands.activate('A'),
              }),
              ActionButton({
                label: Strings.accountB,
                pendingLabel: Strings.switching,
                onPress: () => commands.activate('B'),
              }),
            ],
          }),
        ],
      }),
    ],
  });
}
