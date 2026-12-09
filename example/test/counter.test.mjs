import { mount } from '../../packages/dom/src/index.mjs';
import { expect, it } from '../../tool/browser_test_lib.mjs';
import { createCounter } from '../src/controls/Counter.mjs';

it('updates the mounted counter in place and removes its listener on unmount', () => {
  const root = document.createElement('div');
  const { unmount } = mount(root, createCounter);
  const button = root.querySelector('button');
  const value = root.querySelector('output');

  try {
    expect(value.textContent).toBe('0');
    button.click();
    button.click();
    expect(root.querySelector('button')).toBe(button);
    expect(root.querySelector('output')).toBe(value);
    expect(value.textContent).toBe('2');
  } finally {
    unmount();
  }
  expect(root.childNodes.length).toBe(0);
  button.click();
  expect(value.textContent).toBe('2');
});
