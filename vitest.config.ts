import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = dirname(fileURLToPath(import.meta.url));

// One runner for every workspace. DOM and UI tests opt into jsdom via `@vitest-environment jsdom`.
export default defineConfig({
  oxc: {
    jsx: {
      runtime: 'automatic',
      importSource: '@vanilla-web-starter/dom',
    },
  },
  resolve: {
    alias: {
      '@vanilla-web-starter/dom/jsx-dev-runtime': resolve(
        root,
        'packages/dom/src/jsx-dev-runtime.ts',
      ),
      '@vanilla-web-starter/dom/jsx-runtime': resolve(root, 'packages/dom/src/jsx-runtime.ts'),
      '@vanilla-web-starter/dom/testing': resolve(root, 'packages/dom/src/testing.ts'),
      '@vanilla-web-starter/dom/client': resolve(root, 'packages/dom/src/client.ts'),
      '@vanilla-web-starter/dom': resolve(root, 'packages/dom/src/index.ts'),
    },
  },
  test: {
    include: [
      'packages/*/test/**/*.test.{ts,tsx}',
      'example/test/**/*.test.{ts,tsx}',
      'tool/test/**/*.test.mjs',
    ],
    environment: 'node',
    restoreMocks: true,
  },
});
