import { mount } from '../../packages/dom/src/index.mjs';
import { createStarterRoot } from './app/StarterRoot.mjs';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

mount(root, (scope) => createStarterRoot(scope));
