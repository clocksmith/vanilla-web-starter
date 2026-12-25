import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const checker = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'check_syntax.mjs');

/** Runs a copy of the checker on a repository holding one valid module and the given file. */
function checkWith(name, source = '') {
  const root = mkdtempSync(join(tmpdir(), 'check-syntax-'));
  try {
    for (const dir of ['packages', 'example', 'tool']) mkdirSync(join(root, dir));
    cpSync(checker, join(root, 'tool/check_syntax.mjs'));
    writeFileSync(join(root, 'packages', name), source);
    return spawnSync(process.execPath, [join(root, 'tool/check_syntax.mjs')], { encoding: 'utf8' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('check_syntax', () => {
  it('accepts plain JavaScript and leaves other files alone', () => {
    assert.equal(checkWith('a.mjs', 'export const a = 1;\n').status, 0);
    assert.equal(checkWith('notes.md').status, 0);
  });

  it('rejects TypeScript and JSX files even when nothing imports them', () => {
    for (const name of ['a.ts', 'a.d.ts', 'a.mts', 'a.cts', 'a.tsx', 'a.jsx']) {
      const result = checkWith(name);
      assert.notEqual(result.status, 0, name);
      assert.match(result.stderr, /TypeScript and JSX source is not permitted/, name);
    }
  });

  it('rejects a module that does not parse', () => {
    assert.equal(checkWith('a.mjs', 'export const = 1;\n').status, 1);
  });
});
