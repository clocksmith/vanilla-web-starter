import { defineConfig } from 'vite';

export default defineConfig({
  oxc: {
    jsx: {
      runtime: 'automatic',
      importSource: '@vanilla-web-starter/dom',
    },
  },
  build: { outDir: 'dist/web' },
});
