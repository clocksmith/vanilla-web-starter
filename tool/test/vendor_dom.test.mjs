import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'vendor_dom.mjs');

/** A throwaway starter repository with one runtime module and the script, plus an app next to it. */
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'vendor-dom-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const starter = join(root, 'vanilla-web-starter');
  const app = join(root, 'app');
  mkdirSync(join(starter, 'packages/dom/src'), { recursive: true });
  mkdirSync(join(starter, 'types/dom'), { recursive: true });
  mkdirSync(join(starter, 'tool'), { recursive: true });
  mkdirSync(app);
  cpSync(script, join(starter, 'tool/vendor_dom.mjs'));
  const git = (...args) => execFileSync('git', ['-C', starter, ...args], { stdio: 'pipe' }).toString().trim();
  git('init', '-q');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'fixture');
  const commit = (files) => {
    for (const [path, text] of Object.entries(files)) writeFileSync(join(starter, path), text);
    git('add', '-A');
    git('commit', '-q', '-m', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  const run = (command, ...args) => spawnSync(process.execPath, [command, ...args], { cwd: app, encoding: 'utf8' });
  return { starter, app, commit, run };
}

const WRITE = ['--write', '--into', 'vendor/dom', '--script', 'scripts/vendor-dom.mjs'];
const CHECK = ['--check', '--into', 'vendor/dom'];

test('write copies the committed runtime and the script; the copy checks clean', (t) => {
  const { starter, app, commit, run } = fixture(t);
  const pinned = commit({ 'packages/dom/src/dom.mjs': 'export const a = 1;\n', 'types/dom/dom.d.mts': 'export const a: number;\n' });
  writeFileSync(join(starter, 'packages/dom/src/dom.mjs'), 'export const a = 2; // uncommitted\n');
  const written = run(join(starter, 'tool/vendor_dom.mjs'), ...WRITE);
  assert.equal(written.status, 0, written.stderr);
  assert.equal(readFileSync(join(app, 'vendor/dom/dom.mjs'), 'utf8'), 'export const a = 1;\n');
  const manifest = JSON.parse(readFileSync(join(app, 'vendor/dom/UPSTREAM.json'), 'utf8'));
  assert.equal(manifest.commit, pinned);
  assert.equal(manifest.script.path, 'scripts/vendor-dom.mjs');
  const checked = run('scripts/vendor-dom.mjs', ...CHECK);
  assert.equal(checked.status, 0, checked.stderr);
});

test('check fails on an edited copy, a stale extra file, a missing file and an edited script', (t) => {
  const { starter, app, commit, run } = fixture(t);
  commit({ 'packages/dom/src/dom.mjs': 'export const a = 1;\n', 'types/dom/dom.d.mts': 'export const a: number;\n' });
  assert.equal(run(join(starter, 'tool/vendor_dom.mjs'), ...WRITE).status, 0);
  const breakages = [
    ['edit', () => writeFileSync(join(app, 'vendor/dom/dom.mjs'), 'export const a = 3;\n'), /copy: dom\.mjs/],
    ['stale', () => writeFileSync(join(app, 'vendor/dom/dom.ts'), 'export const a = 1;\n'), /copy: dom\.ts/],
    ['missing', () => rmSync(join(app, 'vendor/dom/dom.d.mts')), /copy: dom\.d\.mts/],
    ['script', () => writeFileSync(join(app, 'scripts/vendor-dom.mjs'), readFileSync(join(app, 'scripts/vendor-dom.mjs'), 'utf8') + '\n// edited\n'), /script: scripts\/vendor-dom\.mjs/],
  ];
  for (const [label, breakIt, message] of breakages) {
    assert.equal(run(join(starter, 'tool/vendor_dom.mjs'), ...WRITE).status, 0);
    breakIt();
    const checked = run(join(starter, 'tool/vendor_dom.mjs'), ...CHECK);
    assert.equal(checked.status, 1, label);
    assert.match(checked.stderr, message, label);
  }
});

test('check compares the copy with the pinned commit when the starter is next to the app', (t) => {
  const { starter, app, commit, run } = fixture(t);
  commit({ 'packages/dom/src/dom.mjs': 'export const a = 1;\n', 'types/dom/dom.d.mts': 'export const a: number;\n' });
  assert.equal(run(join(starter, 'tool/vendor_dom.mjs'), ...WRITE).status, 0);
  commit({ 'packages/dom/src/dom.mjs': 'export const a = 2;\n' });
  assert.equal(run('scripts/vendor-dom.mjs', ...CHECK).status, 0, 'a newer starter commit does not fail the pinned copy');

  const manifestPath = join(app, 'vendor/dom/UPSTREAM.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  writeFileSync(join(app, 'vendor/dom/dom.mjs'), 'export const a = 9;\n');
  manifest.files['dom.mjs'] = `sha256:${execFileSync('shasum', ['-a', '256'], { input: 'export const a = 9;\n' }).toString().split(' ')[0]}`;
  writeFileSync(manifestPath, JSON.stringify(manifest));
  const checked = run('scripts/vendor-dom.mjs', ...CHECK);
  assert.equal(checked.status, 1);
  assert.match(checked.stderr, /pinned commit: dom\.mjs/);
});

test('write refuses a module without a declaration and leaves the old copy', (t) => {
  const { starter, app, commit, run } = fixture(t);
  commit({ 'packages/dom/src/dom.mjs': 'export const a = 1;\n', 'types/dom/dom.d.mts': 'export const a: number;\n' });
  assert.equal(run(join(starter, 'tool/vendor_dom.mjs'), ...WRITE).status, 0);
  commit({ 'packages/dom/src/extra.mjs': 'export const b = 1;\n' });
  const written = run(join(starter, 'tool/vendor_dom.mjs'), ...WRITE);
  assert.equal(written.status, 1);
  assert.match(written.stderr, /no declaration for \[extra\.mjs\]/);
  assert.equal(readFileSync(join(app, 'vendor/dom/dom.mjs'), 'utf8'), 'export const a = 1;\n');
  assert.equal(run('scripts/vendor-dom.mjs', ...CHECK).status, 0);
});
