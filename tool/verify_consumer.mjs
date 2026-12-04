// Proves the packages work for an app outside this workspace: pack core, dom and ui, install
// the tarballs into a throwaway project, type-check a consumer in strict mode, render into jsdom
// with zero React, and confirm internal files cannot be imported. Needs built packages (`npm run build`).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const versions = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).devDependencies;

const work = mkdtempSync(join(tmpdir(), 'vanilla-web-starter-consumer-'));
try {
  const tarballs = {};
  for (const name of ['core', 'dom', 'ui']) {
    const directory = join(root, 'packages', name);
    if (!existsSync(join(directory, 'dist', 'index.js'))) {
      throw new Error(`packages/${name} is not built. Run "npm run build" first.`);
    }
    const [packed] = JSON.parse(
      run('npm', ['pack', '--json', '--pack-destination', work], directory),
    );
    const files = packed.files.map((file) => file.path);
    const unexpected = files.filter(
      (path) => !/^(dist\/|package\.json$|styles\.css$|README\.md$)/.test(path),
    );
    if (unexpected.length > 0)
      throw new Error(`${packed.name} would publish unexpected files: ${unexpected.join(', ')}`);
    if (files.some((path) => /\.test\.|^src\/|^test\//.test(path)))
      throw new Error(`${packed.name} would publish sources or tests`);
    tarballs[packed.name] = `file:${join(work, packed.filename)}`;
  }

  const consumer = join(work, 'consumer');
  run('mkdir', ['-p', join(consumer, 'src')], work);
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify(
      {
        name: 'independent-consumer',
        private: true,
        type: 'module',
        dependencies: tarballs,
        devDependencies: {
          jsdom: versions.jsdom,
          typescript: versions.typescript,
          '@types/node': versions['@types/node'],
        },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(consumer, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        lib: ['ES2022', 'DOM'],
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        noUncheckedIndexedAccess: true,
        verbatimModuleSyntax: true,
        skipLibCheck: false,
        types: ['node'],
        rootDir: 'src',
        outDir: 'out',
      },
      include: ['src'],
    }),
  );
  writeFileSync(
    join(consumer, 'src', 'env.d.ts'),
    `declare module 'jsdom' {
  export class JSDOM {
    constructor(html: string);
    readonly window: Window & typeof globalThis;
  }
}
`,
  );
  writeFileSync(
    join(consumer, 'src', 'main.ts'),
    `import { AppFailure, Diagnostics, SessionCoordinator, type FailureKind, type SessionState } from '@vanilla-web-starter/core';
import { el, keyedList, mount, setInputValue } from '@vanilla-web-starter/dom';
import { cleanup, render } from '@vanilla-web-starter/dom/testing';
import { ActionButton, AsyncContent, PageSurface, UiTheme, createNoticeHost } from '@vanilla-web-starter/ui';

const records: unknown[] = [];
const coordinator = new SessionCoordinator({ diagnostics: new Diagnostics({ sink: (record) => records.push(record) }) });
const seen: SessionState['status'][] = [];
coordinator.watch((state) => seen.push(state.status));
await coordinator.activate({ accountId: 'consumer' });
const session = coordinator.state.session;
if (!session?.isActive) throw new Error('session did not become ready');
await coordinator.signOut();
if (session.isActive) throw new Error('session was not revoked on sign-out');
const kind: FailureKind = new AppFailure('conflict').kind;
await coordinator.dispose();

// Mount via a lightweight DOM created in Node without any framework or JSX runtime.
const jsdomMod = (await import('jsdom')) as { JSDOM: new (html: string) => { window: Window & typeof globalThis } };
const dom = new jsdomMod.JSDOM('<!doctype html><html><body><div id="app"></div></body></html>');
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Node: dom.window.Node,
  Element: dom.window.Element,
  HTMLElement: dom.window.HTMLElement,
  SVGElement: dom.window.SVGElement,
  HTMLLabelElement: dom.window.HTMLLabelElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
});

const listHost = el('ul');
const list = keyedList<{ id: string }>(listHost, (item) => item.id, (item) => ({
  element: el('li', null, item.id),
  update(next) {
    // keep stable item
    void next;
  },
}));
list.update([{ id: '1' }]);
list.dispose();
const probeInput = el('input', { type: 'text', value: 'a' });
setInputValue(probeInput, 'ab');

const renderedView = render(() => el('span', null, 'testing'));
if (renderedView.container.textContent !== 'testing') throw new Error('dom/testing render failed');
cleanup();

const container = dom.window.document.getElementById('app')!;
const root = mount(container, (scope) => {
  const { element } = createNoticeHost(scope, {
    children: PageSurface({
      title: 'Consumer',
      children: [
        AsyncContent({
          loadingLabel: 'Loading',
          emptyLabel: 'Empty',
          retryLabel: 'Retry',
          content: el('p', null, 'content'),
        }),
        ActionButton({ label: 'Go', pendingLabel: 'Going', onPress: () => {} }),
      ],
    }),
  });
  return UiTheme({ seedColor: '#315b54', children: element });
});
const html = container.innerHTML;
root.unmount();
if (!html.includes('<h1') || !html.includes('Go') || !html.includes('content')) throw new Error('ui did not render');

import.meta.resolve('@vanilla-web-starter/ui/styles.css');
for (const internal of [
  '@vanilla-web-starter/core/dist/session.js',
  '@vanilla-web-starter/core/src/session.ts',
  '@vanilla-web-starter/dom/dist/lifecycle.js',
  '@vanilla-web-starter/ui/dist/theme.js',
]) {
  let reachable = true;
  try {
    await import(internal);
  } catch {
    reachable = false;
  }
  if (reachable) throw new Error(internal + ' must not be importable');
}
console.log(JSON.stringify({ seen, kind, diagnostics: records.length, rendered: html.length > 0 }));
`,
  );

  run('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline'], consumer);
  run(join(consumer, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.json'], consumer);
  const output = JSON.parse(run('node', ['out/main.js'], consumer).trim().split('\n').at(-1));
  const expected = {
    seen: ['signedOut', 'transitioning', 'ready', 'transitioning', 'signedOut', 'closed'],
    kind: 'conflict',
    diagnostics: 2,
    rendered: true,
  };
  if (JSON.stringify(output) !== JSON.stringify(expected)) {
    throw new Error(
      `Consumer output differs.\n expected ${JSON.stringify(expected)}\n received ${JSON.stringify(output)}`,
    );
  }
  console.log(
    'Independent consumer: packed, installed, type-checked and ran against the public entries only.',
  );
} catch (error) {
  console.error(error.stdout || '', error.stderr || '');
  console.error(String(error.message ?? error));
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
