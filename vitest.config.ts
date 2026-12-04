import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = dirname(fileURLToPath(import.meta.url));

// One runner for every workspace. DOM and UI tests opt into jsdom via `@vitest-environment jsdom`.
export default defineConfig({
  resolve: {
    alias: {
      '@vanilla-web-starter/core': resolve(root, 'packages/core/src/index.ts'),
      '@vanilla-web-starter/dom/testing': resolve(root, 'packages/dom/src/testing.ts'),
      '@vanilla-web-starter/dom': resolve(root, 'packages/dom/src/index.ts'),
      '@vanilla-web-starter/ui': resolve(root, 'packages/ui/src/index.ts'),
    },
  },
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'example/test/**/*.test.ts',
      'tool/test/**/*.test.mjs',
    ],
    environment: 'node',
    restoreMocks: true,
  },
});
