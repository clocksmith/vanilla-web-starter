import { mount } from '../../packages/dom/src/index.mjs';
import { createStarterRoot, createTemplateServices } from './app/StarterRoot.mjs';
import { createGuestAuth } from './app/composition.mjs';
import { createBrowserPersistence } from './features/tasks/infrastructure/taskPersistence.mjs';
import { createHttpTaskTransport } from './features/tasks/infrastructure/httpTaskTransport.mjs';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const mode = new URLSearchParams(location.search);
// All choices are development adapters. A deployment replaces the plugins at composition.
const createServices = () =>
  createTemplateServices({
    ...(mode.get('auth') === 'guest' ? { auth: createGuestAuth } : {}),
    ...(mode.get('transport') === 'http'
      ? { transport: createHttpTaskTransport({ baseUrl: '/demo-api/tasks', demo: true }) }
      : mode.get('persistence') === 'memory'
        ? {}
        : {
            persistence: createBrowserPersistence({
              getItem: (key) => localStorage.getItem(key),
              setItem: (key, value) => localStorage.setItem(key, value),
            }),
          }),
  });

mount(root, (scope) => createStarterRoot(scope, { createServices }));
