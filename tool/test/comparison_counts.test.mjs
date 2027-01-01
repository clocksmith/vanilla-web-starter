import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const records = readFileSync(new URL('docs/comparison.doc.jsonl', root), 'utf8')
  .trimEnd().split('\n').map((line) => JSON.parse(line));
const text = records.map((record) => record.text ?? record.value ?? '').join('\n');
const inventory = (name) => {
  const rows = records.filter((row) => row.type === 'row' && row.cells[0].trim() === name);
  assert.equal(rows.length, 1, 'expected a single inventory row for ' + name);
  return rows[0].cells.slice(1).map((cell) => number(cell.trim()));
};
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const number = (value) => Number(value.replaceAll(',', ''));
const policy = JSON.parse(read('tool/architecture.json'));

test('comparison inventory equals the current package source, not docs or checks', () => {
  const total = [0, 0];
  for (const name of ['core', 'dom', 'ui']) {
    const directory = new URL(`packages/${name}/src/`, root);
    const files = readdirSync(directory, { withFileTypes: true })
      .filter((file) => file.isFile() && file.name.endsWith('.mjs'));
    const lines = files.reduce((sum, file) => {
      const source = readFileSync(new URL(file.name, directory), 'utf8');
      return sum + (source ? source.split('\n').length - Number(source.endsWith('\n')) : 0);
    }, 0);
    const actual = [files.length, lines];
    assert.deepEqual(inventory(name), actual, name);
    total[0] += actual[0];
    total[1] += actual[1];
  }
  assert.deepEqual(inventory('Total'), total);
});

test('comparison architecture claims match the actively checked policy', () => {
  const claim = text.match(/enforces (\d+)\s+ownership layers/);
  assert.ok(claim, 'missing ownership layer count');
  assert.equal(Number(claim[1]), Object.keys(policy.layers).length);
  assert.deepEqual(policy.layers.domain.dependsOn, ['core', 'domain']);
  assert.equal(Boolean(policy.layers.domain.platform), false);
  assert.equal(Boolean(policy.layers.presentation.markup), false);
  assert.ok(Object.values(policy.layers).every((layer) => layer.packages.length === 0));
  assert.ok(['core', 'dom', 'ui'].every((name) =>
    policy.publicEntries[`packages/${name}`].includes(`packages/${name}/src/index.mjs`)));
  const gate = read('tool/check.sh');
  for (const check of ['check_syntax.mjs', 'check_boundaries.mjs', 'check_types.mjs', 'test_browser.mjs', 'smoke_browser.mjs']) {
    assert.ok(gate.includes(check), `comparison claims a gate that is absent: ${check}`);
  }
});

test('comparison pins external evidence and labels the historical benchmark', () => {
  for (const repository of ['react-starter', 'flutter-starter']) {
    assert.match(text, new RegExp(`github\\.com/clocksmith/${repository}/tree/[0-9a-f]{40}`));
  }
  assert.match(text, /historical starter revisions/);
  assert.match(text, /vanilla `b4ec520b`/);
  assert.match(text, /React `a93843f2`/);
  assert.match(text, /Flutter was not an arm/);
});
