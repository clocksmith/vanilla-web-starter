import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const lines = (name) => readdirSync(new URL(`packages/${name}/src/`, root))
  .filter((file) => file.endsWith('.mjs'))
  .reduce((sum, file) => sum + readFileSync(new URL(`packages/${name}/src/${file}`, root), 'utf8').split('\n').length - 1, 0);

test('docs/comparison.md states the real size of the runtime', () => {
  const text = readFileSync(new URL('docs/comparison.md', root), 'utf8').replace(/\s+/g, ' ');
  const claim = text.match(/`packages\/dom\/src` is ([\d,]+) lines, and the three packages together are about ([\d,]+) lines/);
  assert.ok(claim, 'the size sentence changed: update this test');
  const [dom, total] = claim.slice(1).map((number) => Number(number.replaceAll(',', '')));
  assert.equal(dom, lines('dom'));
  const actual = lines('core') + lines('dom') + lines('ui');
  assert.ok(Math.abs(total - actual) <= 50, `the text says about ${total}; the source has ${actual}`);
});
