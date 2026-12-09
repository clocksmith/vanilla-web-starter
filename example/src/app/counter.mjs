import { mount } from '../../../packages/dom/src/index.mjs';
import { createCounter } from '../controls/Counter.mjs';

mount(document.getElementById('root'), createCounter);
