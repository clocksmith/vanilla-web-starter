import '@vanilla-web-starter/ui/styles.css';
import { defineLightElement } from '@vanilla-web-starter/dom';
import { StarterRoot } from './app/StarterRoot';

defineLightElement('starter-app', () => <StarterRoot />);

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

const rootEl = document.createElement('starter-app') as HTMLElement & { props: unknown };
rootEl.props = {};
container.replaceChildren(rootEl);
