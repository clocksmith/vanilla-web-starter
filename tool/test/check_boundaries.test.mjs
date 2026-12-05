import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkArchitecture, inspectSource } from '../check_boundaries.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const policy = JSON.parse(readFileSync(join(repo, 'tool', 'architecture.json'), 'utf8'));

/** A minimal tree that satisfies the real policy. Each test breaks exactly one thing. */
const baseline = {
  'package.json': JSON.stringify({
    workspaces: ['packages/core', 'packages/dom', 'packages/ui', 'example'],
  }),
  'packages/core/package.json': JSON.stringify({
    name: '@vanilla-web-starter/core',
    exports: { '.': './dist/index.js' },
  }),
  'packages/core/src/index.ts': `export * from './failure.js';\n`,
  'packages/core/src/failure.ts': `export type FailureKind = 'unexpected';\n`,
  'packages/dom/package.json': JSON.stringify({
    name: '@vanilla-web-starter/dom',
    exports: {
      '.': './dist/index.js',
      './testing': './dist/testing.js',
    },
  }),
  'packages/dom/src/index.ts': `export type DomChild = unknown;\nexport type Scope = { dispose(): void };\nexport const el = (tag: string) => document.createElement(tag);\nexport const mount = (c: Element, b: (s: Scope) => Node) => ({ unmount: () => { void c; void b; } });\n`,
  'packages/ui/package.json': JSON.stringify({
    name: '@vanilla-web-starter/ui',
    exports: { '.': './dist/index.js', './styles.css': './styles.css' },
    peerDependencies: { '@vanilla-web-starter/dom': '^0.1.0' },
  }),
  'packages/ui/src/index.ts': `import { el, type DomChild } from '@vanilla-web-starter/dom';\nexport function Box({ children }: { children?: DomChild }) {\n  void children;\n  return el('div');\n}\n`,
  'example/src/l10n/strings.ts': `import type { FailureKind } from '@vanilla-web-starter/core';\nexport const label = (kind: FailureKind) => kind;\n`,
  'example/src/design_system/branding.ts': `export const seed = '#315b54';\n`,
  'example/src/features/tasks/domain/task.ts': `import type { FailureKind } from '@vanilla-web-starter/core';\nexport type Task = { id: string; failure?: FailureKind };\n`,
  'example/src/features/tasks/infrastructure/api.ts': `import type { Task } from '../domain/task';\nexport const load = async (): Promise<Task[]> => (await fetch('/tasks')).json();\n`,
  'example/src/features/tasks/presentation/Screen.ts': `import { Box } from '@vanilla-web-starter/ui';\nimport type { Scope } from '@vanilla-web-starter/dom';\nimport type { Task } from '../domain/task';\nimport { label } from '../../../l10n/strings';\nexport function Screen(scope: Scope, task: Task | null) {\n  void scope;\n  return Box({ children: task?.failure ? label(task.failure) : null });\n}\n`,
  'example/src/app/App.ts': `import type { Scope } from '@vanilla-web-starter/dom';\nimport { load } from '../features/tasks/infrastructure/api';\nimport { Screen } from '../features/tasks/presentation/Screen';\nimport { seed } from '../design_system/branding';\nexport function App(scope: Scope) {\n  void load;\n  void seed;\n  void document.title;\n  return Screen(scope, null);\n}\n`,
};

const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function tree(changes = {}) {
  const root = mkdtempSync(join(tmpdir(), 'vws-boundaries-'));
  roots.push(root);
  for (const [path, content] of Object.entries({ ...baseline, ...changes })) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const rulesFor = (changes, file) =>
  checkArchitecture({ root: tree(changes), policy })
    .filter((violation) => !file || violation.file === file)
    .map((violation) => violation.rule);

const presentation = 'example/src/features/tasks/presentation/Screen.ts';
const domain = 'example/src/features/tasks/domain/task.ts';

describe('checkArchitecture', () => {
  it('accepts the baseline tree and the real repository', () => {
    expect(checkArchitecture({ root: tree(), policy })).toEqual([]);
    expect(checkArchitecture({ root: repo, policy })).toEqual([]);
  });

  it('rejects a layer reaching a layer it may not depend on, by any import form', () => {
    const forms = [
      `import { load } from '../infrastructure/api';\nexport const x = load;\n`,
      `import type { load } from '../infrastructure/api';\nexport type X = typeof load;\n`,
      `export { load } from '../infrastructure/api';\n`,
      `export * from '../infrastructure/api';\n`,
      `export const x = () => import('../infrastructure/api');\n`,
      `export type X = import('../infrastructure/api').Missing;\n`,
    ];
    for (const source of forms)
      expect(rulesFor({ [presentation]: source }, presentation), source).toEqual(['layer']);
    expect(
      rulesFor({
        'packages/core/src/failure.ts': `import '@vanilla-web-starter/ui';\nexport type FailureKind = 'unexpected';\n`,
      }),
    ).toEqual(['layer']);
    expect(
      rulesFor(
        {
          [domain]: `import { Box } from '@vanilla-web-starter/ui';\nexport type Task = { id: string; box: typeof Box };\n`,
        },
        domain,
      ),
    ).toEqual(['layer']);
  });

  it('rejects external packages, including react, across every layer', () => {
    expect(
      rulesFor(
        {
          [domain]: `import { useState } from 'react';\nexport type Task = { id: string; s: typeof useState };\n`,
        },
        domain,
      ),
    ).toEqual(['external-package']);
    expect(
      rulesFor(
        {
          [presentation]: `import { useState } from 'react';\nexport const x = useState;\n`,
        },
        presentation,
      ),
    ).toEqual(['external-package']);
    expect(rulesFor({ 'packages/dom/src/index.ts': `export * from 'left-pad';\n` })).toEqual([
      'external-package',
    ]);
  });

  it('rejects reaching past a package public entry, by name or by path', () => {
    expect(
      rulesFor(
        {
          [domain]: `import type { FailureKind } from '@vanilla-web-starter/core/src/failure';\nexport type Task = { id: string; f: FailureKind };\n`,
        },
        domain,
      ),
    ).toEqual(['internal-access']);
    expect(
      rulesFor(
        {
          [domain]: `import type { FailureKind } from '../../../../../packages/core/src/failure';\nexport type Task = { id: string; f: FailureKind };\n`,
        },
        domain,
      ),
    ).toEqual(['cross-package']);
    expect(
      rulesFor({ 'packages/core/src/index.ts': `export * from '@vanilla-web-starter/core';\n` }),
    ).toEqual(['self-import']);
  });

  it('rejects coupling between features', () => {
    const other = 'example/src/features/billing/domain/invoice.ts';
    expect(
      rulesFor(
        {
          [other]: `import type { Task } from '../../tasks/domain/task';\nexport type Invoice = { task: Task };\n`,
        },
        other,
      ),
    ).toEqual(['cross-feature']);
  });

  it('rejects platform globals outside dom, infrastructure and composition', () => {
    expect(
      rulesFor(
        { [presentation]: `export const where = () => window.location.href;\n` },
        presentation,
      ),
    ).toEqual(['platform']);
    expect(
      rulesFor(
        {
          [domain]: `export type Task = { id: string };\nexport const save = () => localStorage.setItem('a', 'b');\n`,
        },
        domain,
      ),
    ).toEqual(['platform']);
    const local = `export type Task = { id: string; document: string };\nexport const read = (history: string[]) => {\n  const location = history.at(-1);\n  const self = { postMessage: () => {} };\n  self.postMessage();\n  return { location, window: 1, text: ({} as { document: string }).document };\n};\n`;
    expect(rulesFor({ [domain]: local }, domain)).toEqual([]);

    // Parameter shadowing in one function must not mask global platform usage elsewhere in the file.
    const shadowed = `export const safe = (document: string) => document;\nexport const leak = () => document.title;\n`;
    expect(rulesFor({ [presentation]: shadowed }, presentation)).toEqual(['platform']);

    // globalThis and unbound self must be rejected.
    expect(
      rulesFor({ [presentation]: `export const g = () => globalThis.document;\n` }, presentation),
    ).toEqual(['platform']);
    expect(
      rulesFor({ [domain]: `export const s = () => self.postMessage('hi');\n` }, domain),
    ).toEqual(['platform']);
  });

  it('restricts which DOM runtime symbols presentation may import across every syntax form', () => {
    expect(
      rulesFor(
        {
          [presentation]: `import { el } from '@vanilla-web-starter/dom';\nexport const Screen = () => el('div');\n`,
        },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        {
          [presentation]: `export const loadDom = () => import('@vanilla-web-starter/dom');\n`,
        },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        {
          [presentation]: `import * as dom from '@vanilla-web-starter/dom';\nexport const s = dom;\n`,
        },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        {
          [presentation]: `export * from '@vanilla-web-starter/dom';\n`,
        },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        {
          [presentation]: `import type { el } from '@vanilla-web-starter/dom';\nexport type E = typeof el;\n`,
        },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        {
          [presentation]: `export type S = import('@vanilla-web-starter/dom').el;\n`,
        },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
  });

  it('blocks imperative DOM markup and style mutations outside the ui owner while permitting composition', () => {
    const forbidden = [
      `export const bad = (n: HTMLElement) => { n.innerHTML = '<b>x</b>'; };\n`,
      `export const bad = (n: HTMLElement) => { n.className = 'card'; };\n`,
      `export const bad = (n: HTMLElement) => { n.classList.add('card'); };\n`,
      `export const bad = (n: HTMLElement) => { n.style.color = 'red'; };\n`,
      `export const bad = (n: HTMLElement) => { n.setAttribute('style', 'color:red'); };\n`,
      `export const bad = (n: HTMLElement) => { n.insertAdjacentHTML('beforeend', 'x'); };\n`,
    ];
    for (const source of forbidden) {
      expect(rulesFor({ [presentation]: source }, presentation), source).toEqual(['markup']);
    }
    const allowed = `import { setChildren, type DomChild } from '@vanilla-web-starter/dom';\nexport const ok = (slot: Element, child: DomChild) => {\n  const opts = { style: 'compact', className: 'note' };\n  setChildren(slot, child);\n  return opts.style;\n};\n`;
    expect(rulesFor({ [presentation]: allowed }, presentation)).toEqual([]);
  });

  it('enforces style ownership in packages/ui/styles.css rather than HTML or app sources', () => {
    expect(
      rulesFor({
        'example/index.html': `<!doctype html><html><head><style>body{margin:0}</style></head><body></body></html>`,
      }),
    ).toEqual(['style-ownership']);
    expect(
      rulesFor({
        'example/src/features/tasks/presentation/extra.css': `.x { color: red; }\n`,
      }),
    ).toEqual(['style-ownership']);
  });

  it('rejects files it cannot classify, dependency cycles, symlinks and manifest drift', () => {
    const stray = 'example/src/misc/helper.ts';
    expect(rulesFor({ [stray]: `export const x = 1;\n` }, stray)).toEqual(['unclassified']);
    const other = 'example/src/features/tasks/domain/status.ts';
    const violations = checkArchitecture({
      root: tree({
        [domain]: `import type { Status } from './status';\nexport type Task = { id: string; status: Status };\n`,
        [other]: `import type { Task } from './task';\nexport type Status = { of: Task };\n`,
      }),
      policy,
    });
    expect(violations.map((violation) => violation.rule)).toEqual(['cycle']);

    const root = tree();
    symlinkSync(
      join(root, 'packages/core/src/failure.ts'),
      join(root, 'example/src/features/tasks/domain/linked.ts'),
    );
    expect(checkArchitecture({ root, policy }).map((violation) => violation.rule)).toEqual([
      'symlink',
    ]);

    expect(
      rulesFor({
        'packages/dom/package.json': JSON.stringify({
          name: '@vanilla-web-starter/dom',
          exports: { '.': './dist/index.js' },
          dependencies: { react: '^19.0.0' },
        }),
      }),
    ).toEqual(['manifest', 'manifest']);
  });
});

describe('inspectSource', () => {
  it('collects every form of module reference', () => {
    const facts = inspectSource(
      `import a from 'a';\nimport type { B } from 'b';\nexport { c } from 'c';\nexport * from 'd';\nconst e = import('e');\nconst f = require('f');\ntype G = import('g').G;\nimport h = require('h');\n`,
      'x.ts',
    );
    expect(facts.specifiers.sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  });
});
