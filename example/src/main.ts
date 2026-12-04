import { mount } from '@vanilla-web-starter/dom';
import '@vanilla-web-starter/ui/styles.css';
import { createStarterRoot } from './app/StarterRoot';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

mount(root, (scope) => createStarterRoot(scope));
