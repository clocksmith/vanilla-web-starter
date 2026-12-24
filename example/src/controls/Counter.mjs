import { createSignal, el } from '../../../packages/dom/src/index.mjs';

export function createCounter(scope) {
  const count = createSignal(0);
  const value = el('output', { attrs: { 'aria-label': 'Count' } });
  const button = el('button', { type: 'button' }, 'Add one');

  scope.listen(button, 'click', () => count.set((n) => n + 1));
  scope.bind(
    count,
    (n) => n,
    (n) => {
      value.textContent = String(n);
    },
  );

  return el('main', {}, el('h1', {}, 'Counter'), value, ' ', button);
}
