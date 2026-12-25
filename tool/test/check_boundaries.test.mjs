import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, describe, it } from 'node:test';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '../browser_test_lib.mjs';
import { checkArchitecture, inspectSource } from '../check_boundaries.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const policy = JSON.parse(readFileSync(join(repo, 'tool', 'architecture.json'), 'utf8'));

/** A minimal zero-dependency .mjs tree satisfying the policy. */
const baseline = {
  'packages/core/src/index.mjs': `export * from './failure.mjs';\n`,
  'packages/core/src/failure.mjs': `export const failureKind = 'unexpected';\n`,
  'packages/dom/src/index.mjs': `export const el = (tag) => document.createElement(tag);\nexport const mount = (c, b) => ({ unmount: () => { void c; void b; } });\nexport const createSignal = (v) => ({ get: () => v, subscribe: () => () => {} });\nexport const createEmitter = () => ({ emit: () => {}, subscribe: () => () => {} });\nexport const keyedList = () => ({ get: () => undefined });\nexport const setChildren = () => {};\nexport const shallowEqual = () => true;\nexport const createScope = () => ({ dispose: () => {} });\nexport const createSlot = () => document.createTextNode('');\n`,
  'packages/ui/src/index.mjs': `import { el } from '../../dom/src/index.mjs';\nexport function Box() {\n  return el('div');\n}\n`,
  'packages/ui/styles.css': `:root { --seed: #315b54; }\n`,
  'example/index.html': `<!doctype html><html><head><link rel="stylesheet" href="../packages/ui/styles.css" /></head><body><script type="module" src="./src/main.mjs"></script></body></html>`,
  'example/src/main.mjs': `import { mount } from '../../packages/dom/src/index.mjs';\nimport { App } from './app/App.mjs';\nexport const boot = (r) => mount(r, App);\n`,
  'example/src/l10n/strings.mjs': `import { failureKind } from '../../../packages/core/src/index.mjs';\nexport const label = (kind = failureKind) => kind;\n`,
  'example/src/design_system/branding.mjs': `export const seed = '#315b54';\n`,
  'example/src/features/tasks/domain/task.mjs': `import { failureKind } from '../../../../../packages/core/src/index.mjs';\nexport const defaultKind = failureKind;\n`,
  'example/src/features/tasks/infrastructure/api.mjs': `import { defaultKind } from '../domain/task.mjs';\nexport const load = async () => ({ kind: defaultKind, data: await (await fetch('/tasks')).json() });\n`,
  'example/src/features/tasks/presentation/Screen.mjs': `import { Box } from '../../../../../packages/ui/src/index.mjs';\nimport { defaultKind } from '../domain/task.mjs';\nimport { label } from '../../../l10n/strings.mjs';\nexport function Screen(task) {\n  return Box({ children: label(task?.failure ?? defaultKind) });\n}\n`,
  'example/src/app/App.mjs': `import { load } from '../features/tasks/infrastructure/api.mjs';\nimport { Screen } from '../features/tasks/presentation/Screen.mjs';\nimport { seed } from '../design_system/branding.mjs';\nexport function App(scope) {\n  void scope;\n  void load;\n  void seed;\n  void document.title;\n  return Screen(null);\n}\n`,
};

const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function tree(changes = {}) {
  const root = mkdtempSync(join(tmpdir(), 'vws-boundaries-'));
  roots.push(root);
  for (const [p, content] of Object.entries({ ...baseline, ...changes })) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), content);
  }
  return root;
}

const rulesFor = (changes, file) =>
  checkArchitecture({ root: tree(changes), policy })
    .filter((violation) => !file || violation.file === file)
    .map((violation) => violation.rule);

const violationsFor = (changes, file) =>
  checkArchitecture({ root: tree(changes), policy }).filter(
    (violation) => !file || violation.file === file,
  );

const presentation = 'example/src/features/tasks/presentation/Screen.mjs';
const domain = 'example/src/features/tasks/domain/task.mjs';

describe('checkArchitecture', () => {
  it('accepts the baseline tree and the real repository', () => {
    expect(checkArchitecture({ root: tree(), policy })).toEqual([]);
    expect(checkArchitecture({ root: repo, policy })).toEqual([]);
  });

  it('forbids package manifests, lockfiles, and node_modules anywhere in the repo', () => {
    expect(rulesFor({ 'package.json': '{"name":"x"}\n' })).toEqual(['no-package-json']);
    expect(rulesFor({ 'example/package-lock.json': '{}' })).toEqual(['no-package-json']);
    expect(rulesFor({ 'example/node_modules/pkg/index.js': '' })).toEqual(['no-package-json']);
  });

  it('forbids code and styles that a page loads from another site', () => {
    const page = 'example/index.html';
    const withTag = (tag) => rulesFor({ [page]: baseline[page].replace('</head>', `${tag}</head>`) }, page);
    for (const tag of [
      '<script src="https://cdn.example/x.js"></script>',
      "<script type=module src='//cdn.example/x.mjs'></script>",
      '<link rel="stylesheet" href="http://cdn.example/x.css" />',
      '<link rel="preload" as="script"\n href=https://cdn.example/x.js>',
      '<link rel="canonical stylesheet" href="https://cdn.example/x.css" />',
      '<script data-note="a > b" src="https://cdn.example/x.js"></script>',
      '<iframe src="https://cdn.example/"></iframe>',
      '<base href="https://cdn.example/" />',
    ]) {
      expect(withTag(tag)).toEqual(['external-code']);
    }
    for (const tag of [
      '<!-- <script src="https://cdn.example/x.js"></script> -->',
      '<link rel="canonical" href="https://example.com/" />',
      '<link rel="icon" href="./icon.svg" />',
      '<link rel="me" href="https://social.example/@x" />',
      '<link rel="alternate" hreflang="fr" href="https://fr.example/" />',
      '<link rel="preconnect" href="https://api.example/" />',
      '<script type="module" src="./src/main.mjs" data-src="https://example.com/"></script>',
    ]) {
      expect(withTag(tag)).toEqual([]);
    }
  });

  it('rejects a layer reaching a layer it may not depend on, by any import form', () => {
    const forms = [
      `import { load } from '../infrastructure/api.mjs';\nexport const x = load;\n`,
      `export { load } from '../infrastructure/api.mjs';\n`,
      `export * from '../infrastructure/api.mjs';\n`,
      `export const x = () => import('../infrastructure/api.mjs');\n`,
    ];
    for (const source of forms) {
      expect(rulesFor({ [presentation]: source }, presentation)).toEqual(['layer']);
    }
    expect(
      rulesFor({
        'packages/core/src/failure.mjs': `import '../../ui/src/index.mjs';\nexport const failureKind = 'unexpected';\n`,
      }),
    ).toEqual(['layer']);
    expect(
      rulesFor(
        {
          [domain]: `import { Box } from '../../../../../packages/ui/src/index.mjs';\nexport const x = Box;\n`,
        },
        domain,
      ),
    ).toEqual(['layer']);
  });

  it('rejects bare external or node package imports across every layer', () => {
    for (const [file, spec] of [
      [domain, 'react'],
      [presentation, 'react'],
      ['packages/dom/src/index.mjs', 'left-pad'],
      [domain, 'node:fs'],
    ]) {
      expect(
        rulesFor({ [file]: `import x from '${spec}';\nexport const out = x;\n` }, file),
      ).toEqual(['external-package']);
    }
  });

  it('rejects reaching past a package public entry or self-importing public entry', () => {
    expect(
      rulesFor(
        {
          [domain]: `import { failureKind } from '../../../../../packages/core/src/failure.mjs';\nexport const f = failureKind;\n`,
        },
        domain,
      ),
    ).toEqual(['internal-access']);
    expect(
      rulesFor({
        'packages/core/src/failure.mjs': `export * from './index.mjs';\n`,
      }, 'packages/core/src/failure.mjs'),
    ).toEqual(['self-import']);
  });

  it('rejects coupling between features', () => {
    const other = 'example/src/features/billing/domain/invoice.mjs';
    expect(
      rulesFor(
        {
          [other]: `import { defaultKind } from '../../tasks/domain/task.mjs';\nexport const kind = defaultKind;\n`,
        },
        other,
      ),
    ).toEqual(['cross-feature']);
  });

  it('rejects platform globals outside dom, infrastructure, services, and composition', () => {
    expect(
      rulesFor(
        { [presentation]: `export const where = () => window.location.href;\n` },
        presentation,
      ),
    ).toEqual(['platform']);
    expect(
      rulesFor(
        { [domain]: `export const save = () => localStorage.setItem('a', 'b');\n` },
        domain,
      ),
    ).toEqual(['platform']);
    const local = `export const read = (history) => {\n  const location = history.at(-1);\n  const self = { postMessage: () => {} };\n  self.postMessage();\n  const obj = { document: 'ok' };\n  return { location, window: 1, text: obj.document };\n};\n`;
    expect(rulesFor({ [domain]: local }, domain)).toEqual([]);

    // Parameter shadowing in one function must not mask global platform usage elsewhere in the file.
    const shadowed = `export const safe = (document) => document;\nexport const leak = () => document.title;\n`;
    expect(rulesFor({ [presentation]: shadowed }, presentation)).toEqual(['platform']);

    // A view's timers belong to its Scope.
    expect(
      rulesFor({ [presentation]: `export const later = (fn) => setTimeout(fn, 10);\n` }, presentation),
    ).toEqual(['platform']);
    expect(
      rulesFor({ [presentation]: `export const later = (scope, fn) => scope.timeout(fn, 10);\n` }, presentation),
    ).toEqual([]);

    // A call right after `{` or `,` is still a call, not an object's method.
    for (const body of [`(f) => { setTimeout(f, 1); }`, `() => { fetch('/x'); }`, `(f) => f(1, fetch('/x'))`]) {
      expect(rulesFor({ [presentation]: `export const go = ${body};\n` }, presentation)).toEqual(['platform']);
    }
    for (const body of [
      `{ fetch() { return 1; } }`,
      `{ a: 1, fetch(x) { return x; } }`,
      `{ async fetch() { return 1; } }`,
      `class { a() {} fetch() {} }`,
      `({ fetch }) => { fetch('/x'); }`,
    ]) {
      expect(rulesFor({ [presentation]: `export const go = ${body};\n` }, presentation)).toEqual([]);
    }

    // globalThis and unbound self must be rejected.
    expect(
      rulesFor({ [presentation]: `export const g = () => globalThis.document;\n` }, presentation),
    ).toEqual(['platform']);
    expect(
      rulesFor({ [domain]: `export const s = () => self.postMessage('hi');\n` }, domain),
    ).toEqual(['platform']);
  });

  it('restricts which DOM runtime symbols presentation may import across every syntax form', () => {
    const domEntry = '../../../../../packages/dom/src/index.mjs';
    expect(
      rulesFor(
        { [presentation]: `import { el } from '${domEntry}';\nexport const Screen = () => el('div');\n` },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        { [presentation]: `export const loadDom = () => import('${domEntry}');\n` },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        { [presentation]: `import * as dom from '${domEntry}';\nexport const s = dom;\n` },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
    expect(
      rulesFor(
        { [presentation]: `export * from '${domEntry}';\n` },
        presentation,
      ),
    ).toEqual(['dom-symbol']);
  });

  it('blocks imperative DOM markup and style mutations outside markup owners', () => {
    const forbidden = [
      `export const bad = (n) => { n.innerHTML = '<b>x</b>'; };\n`,
      `export const bad = (n) => { n.className = 'card'; };\n`,
      `export const bad = (n) => { n.classList.add('card'); };\n`,
      `export const bad = (n) => { n.style.color = 'red'; };\n`,
      `export const bad = (n) => { n.setAttribute('style', 'color:red'); };\n`,
      `export const bad = (n) => { n.insertAdjacentHTML('beforeend', 'x'); };\n`,
      `export const bad = (n) => { n['innerHTML'] = 'x'; };\n`,
      `export const bad = (n) => n.ownerDocument.createElement('div');\n`,
      `export const bad = (n) => n.ownerDocument?.createElementNS('ns', 'path');\n`,
      `export const bad = (n) => { n.replaceWith('x'); };\n`,
      `export const bad = (n) => { n.setHTMLUnsafe('x'); };\n`,
    ];
    for (const source of forbidden) {
      expect(rulesFor({ [presentation]: source }, presentation)).toEqual(['markup']);
    }
    const allowed = `import { setChildren } from '../../../../../packages/dom/src/index.mjs';\nexport const ok = (slot, child) => {\n  const opts = { style: 'compact', className: 'note' };\n  setChildren(slot, child);\n  return opts.style;\n};\n`;
    expect(rulesFor({ [presentation]: allowed }, presentation)).toEqual([]);
  });

  it('sends listeners through a Scope outside the layers that own their own cleanup', () => {
    const source = `export const watch = (n, f) => { n.addEventListener('click', f); };\n`;
    expect(rulesFor({ [presentation]: source }, presentation)).toEqual(['listener']);
    const control = 'example/src/controls/Counter.mjs';
    expect(rulesFor({ [control]: source }, control)).toEqual(['listener']);
    const api = 'example/src/features/tasks/infrastructure/watch.mjs';
    expect(rulesFor({ [api]: source }, api)).toEqual([]);
    const property = `export const watch = (n, f) => { n.onclick = f; };\n`;
    expect(rulesFor({ [presentation]: property }, presentation)).toEqual(['listener']);
    for (const ordinary of [
      `export const stopOn = (signal, stop) => signal.addEventListener('abort', stop);\n`,
      `export const mark = (options) => { options.once = true; };\n`,
      `export const has = (n, f) => n.onclick === f;\n`,
    ])
      expect(rulesFor({ [presentation]: ordinary }, presentation)).toEqual([]);
    const scoped = `export const watch = (scope, n, f) => scope.listen(n, 'click', f);\n`;
    expect(rulesFor({ [presentation]: scoped }, presentation)).toEqual([]);
  });

  it('refuses code and styles held inline in any page', () => {
    const page = 'example/second/index.html';
    const withTag = (tag) => rulesFor({ [page]: `<!doctype html><body>${tag}</body>` }, page);
    for (const tag of [
      '<script>fetch("/x")</script>',
      '<script type="module">import "./src/main.mjs";</script>',
      '<script type="importmap">{"imports":{"x":"https://cdn.example/x.js"}}</script>',
      '<button type="button" onclick="go()">Go</button>',
    ]) {
      expect(withTag(tag)).toEqual(['inline-code']);
    }
    expect(withTag('<style>body{margin:0}</style>')).toEqual(['style-ownership']);
    expect(withTag('<p style="color:red">x</p>')).toEqual(['style-ownership']);
    for (const tag of [
      '<script type="module" src="../src/main.mjs"></script>',
      '<script type="application/json">{"note":"<b style=x onclick=y>"}</script>',
      '<script type="x-shader/x-fragment">void main() {}</script>',
      '<!-- <script>x</script> <p style="color:red"> -->',
      '<p data-style="x" title="one onclick=two">x</p>',
    ]) {
      expect(withTag(tag)).toEqual([]);
    }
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

  it('rejects unclassified files, dependency cycles, symlinks, TypeScript syntax, and parse errors', () => {
    const stray = 'example/src/misc/helper.mjs';
    expect(rulesFor({ [stray]: `export const x = 1;\n` }, stray)).toEqual(['unclassified']);
    const other = 'example/src/features/tasks/domain/status.mjs';
    const violations = checkArchitecture({
      root: tree({
        [domain]: `import { ok } from './status.mjs';\nexport const id = ok;\n`,
        [other]: `import { id } from './task.mjs';\nexport const ok = id;\n`,
      }),
      policy,
    });
    expect(violations.map((violation) => violation.rule)).toEqual(['cycle']);

    const root = tree();
    symlinkSync(
      join(root, 'packages/core/src/failure.mjs'),
      join(root, 'example/src/features/tasks/domain/linked.mjs'),
    );
    expect(checkArchitecture({ root, policy }).map((violation) => violation.rule)).toEqual([
      'symlink',
    ]);

    expect(rulesFor({ [domain]: `export const a: number = 1;\n` }, domain)).toEqual(['parse']);
    expect(rulesFor({ [domain]: `export const = ;\n` }, domain)).toEqual(['parse']);
  });
});

describe('services and controls layers', () => {
  const service = 'example/src/services/inbox-service.js';
  const serviceSource = `const KEY = 'inbox';\nexport function createInboxService() {\n  return { list: async () => JSON.parse(localStorage.getItem(KEY) ?? '[]'), ping: () => fetch('/ping') };\n}\n`;
  const infrastructure = 'example/src/features/tasks/infrastructure/api.mjs';
  const app = 'example/src/app/App.mjs';

  it('accepts supplied .js/.mjs services used by allowed layers', () => {
    expect(
      violationsFor({
        [service]: serviceSource,
        'example/src/services/clock.mjs': `export const now = () => Date.now();\n`,
        'example/src/services/adapter.mjs': `import { createInboxService } from './inbox-service.js';\nimport { now } from './clock.mjs';\nexport const inbox = () => ({ service: createInboxService(), at: now(), where: location.href });\n`,
        [infrastructure]: `import { createInboxService } from '../../../services/inbox-service.js';\nexport const load = () => createInboxService().list();\n`,
        [app]: `import { createInboxService } from '../services/inbox-service.js';\nimport { Screen } from '../features/tasks/presentation/Screen.mjs';\nexport const App = () => Screen(createInboxService());\n`,
      }),
    ).toEqual([]);
  });

  it('lets app-owned controls create elements, set markup, and keep globals out of controls/ui', () => {
    const shared = 'example/src/controls/ThreadRow.mjs';
    const owned = 'example/src/features/tasks/controls/TaskRow.mjs';
    const control = `import { el, setChildren } from '../../../packages/dom/src/index.mjs';\nimport { Box } from '../../../packages/ui/src/index.mjs';\nimport './thread-row.css';\nexport function ThreadRow(title) {\n  const row = el('li');\n  row.className = 'thread-row';\n  row.classList.add('unread');\n  setChildren(row, [Box({}), title]);\n  return row;\n}\n`;
    const controls = {
      [shared]: control,
      'example/src/controls/thread-row.css': `.thread-row { display: grid; }\n`,
      [owned]: `import * as dom from '../../../../../packages/dom/src/index.mjs';\nimport { ThreadRow } from '../../../controls/ThreadRow.mjs';\nimport './task-row.css';\nexport const TaskRow = (title) => ThreadRow(dom.el('b', {}, title));\n`,
      'example/src/features/tasks/controls/task-row.css': `.task-row { gap: 4px; }\n`,
    };
    expect(
      violationsFor({
        ...controls,
        [presentation]: `import { ThreadRow } from '../../../controls/ThreadRow.mjs';\nimport { TaskRow } from '../controls/TaskRow.mjs';\nexport const Screen = () => [ThreadRow('a'), TaskRow('b')];\n`,
        [app]: `import { ThreadRow } from '../controls/ThreadRow.mjs';\nimport '../controls/thread-row.css';\nexport const App = () => ThreadRow('a');\n`,
      }),
    ).toEqual([]);

    for (const file of [shared, 'packages/ui/src/index.mjs']) {
      const found = violationsFor(
        {
          [file]: `export const active = () => [document.activeElement, window.innerWidth, navigator.onLine];\n`,
        },
        file,
      );
      expect(found.map((v) => v.rule)).toEqual(['platform', 'platform', 'platform']);
      expect(found.find((v) => v.message.includes('global "document"')).message).toContain('ownerDocument');
      expect(found.find((v) => v.message.includes('global "window"')).message).toContain('ownerDocument.defaultView');
    }
  });
});

describe('inspectSource', () => {
  it('tracks literal rest names and all destructured bindings without masking free platform references', () => {
    for (const code of [
      'export const f = (rest, ...args) => [rest, args];',
      'export function f({ document, key: window }, [location, ...rest]) { return [document, window, location, rest]; }',
      'export function f(value) { const { document, key: window, nested: { location = 1 } } = value; return [document, window, location]; }',
      'export const f = ({ "[": document, key: window = ")" }, rest = [1, 2]) => [document, window, rest];',
    ]) {
      const { unboundIdentifiers } = inspectSource(code, 'x.mjs');
      expect(unboundIdentifiers.filter((name) => ['rest', 'args', 'document', 'window', 'location'].includes(name))).toEqual([]);
    }
    for (const code of [
      'export function f(value) { const { [document.title]: local } = value; return local; }',
      'export function f(value) { const { local = window.location } = value; return local; }',
      'export const f = ({ local = window.location }) => local;',
    ]) {
      expect(rulesFor({ [domain]: code }, domain)).toEqual(['platform']);
    }
  });

  it('collects static, re-export, dynamic import, and require specifiers cleanly', () => {
    const facts = inspectSource(
      `import a from './a.mjs';\nexport { c } from './c.mjs';\nexport * from './d.mjs';\nconst e = import('./e.mjs');\nconst f = require('./f.mjs');\nexport { a, e, f };\n`,
      'x.mjs',
    );
    expect(facts.specifiers.sort()).toEqual(['./a.mjs', './c.mjs', './d.mjs', './e.mjs', './f.mjs']);
  });
});
