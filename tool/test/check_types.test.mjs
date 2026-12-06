import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTypes, exportedValues } from '../check_types.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** A copy of the real packages and mirror that a test can break. */
function copy() {
  const root = mkdtempSync(join(tmpdir(), 'check-types-'));
  roots.push(root);
  for (const dir of ['packages', 'types']) cpSync(join(repo, dir), join(root, dir), { recursive: true });
  return root;
}

describe('check_types', () => {
  it('accepts the repository as committed', () => {
    assert.deepEqual(checkTypes(repo), []);
  });

  it('reads value exports and ignores type-only ones and comments', () => {
    const found = exportedValues(`/** export function hidden() {} */\nexport declare function a(): void;\nexport type T = 1;\nexport { b, type U, c as d } from './x.mjs';\nexport * from './y.mjs';\n`);
    assert.deepEqual(found, { names: ['a', 'b', 'd'], stars: ['y.mjs'] });
  });

  it('reports a new export that the mirror does not declare', () => {
    const root = copy();
    const file = join(root, 'packages/dom/src/lifecycle.mjs');
    writeFileSync(file, `${readFileSync(file, 'utf8')}\nexport function addedLater() {}\n`);
    assert.deepEqual(checkTypes(root), ['types/dom/lifecycle.d.mts does not declare: addedLater']);
  });

  it('reports a declaration left behind after an export is removed', () => {
    const root = copy();
    const file = join(root, 'types/core/store.d.mts');
    writeFileSync(file, `${readFileSync(file, 'utf8')}\nexport declare function removedLongAgo(): void;\n`);
    assert.deepEqual(checkTypes(root), ['types/core/store.d.mts declares values the module does not export: removedLongAgo']);
  });

  it('reports a module with no declaration file, a stray one, and TypeScript source', () => {
    const root = copy();
    writeFileSync(join(root, 'packages/ui/src/fresh.mjs'), 'export const fresh = 1;\n');
    writeFileSync(join(root, 'types/ui/gone.d.mts'), 'export declare const gone: number;\n');
    writeFileSync(join(root, 'types/ui/source.ts'), 'export const x = 1;\n');
    assert.deepEqual(checkTypes(root).sort(), [
      'types/ui/fresh.d.mts is missing for packages/ui/src/fresh.mjs',
      'types/ui/gone.d.mts: no packages/ui/src/gone.mjs',
      'types/ui/source.ts: only .d.mts declaration files belong in types/',
    ]);
  });
});
