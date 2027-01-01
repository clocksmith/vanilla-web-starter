import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const read = (file) => readFileSync(join(root, file), 'utf8');
const isText = (content) => !content.includes('\0');
// Characters drawn as emoji by default, pictographs, and the selector that turns a symbol into one.
const EMOJI = /[\p{Emoji_Presentation}\u{1F000}-\u{1FAFF}\u{FE0F}]/u;

// A downloaded archive has no list of the project's own files, so there is nothing to read there.
test('no text file contains an emoji (AGENTS.md)', { skip: !existsSync(join(root, '.git')) }, () => {
  assert.ok(EMOJI.test('done \u2705'));
  assert.ok(!EMOJI.test('\u2713 \u2192 \u00a9'));
  const listed = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const files = execFileSync('git', listed, { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((file) => file && existsSync(join(root, file)));
  assert.ok(files.length > 50);
  assert.deepEqual(files.filter((file) => isText(read(file)) && EMOJI.test(read(file))), []);
});

/** What docs/architecture.doc.jsonl says each layer may import, and which `dom` symbols it may name. */
export function documentedLayers(text, names) {
  const rows = new Map();
  for (const line of text.split('\n')) {
    if (!line) continue;
    const record = JSON.parse(line);
    if (record.type !== 'row' || record.cells.length !== 3) continue;
    const [name, dependencies, allowed] = record.cells.map((cell) => cell.trim());
    if (!names.includes(name)) continue;
    const imports = dependencies === 'everything' ? names : dependencies.split(', ');
    rows.set(name, {
      imports: [...imports].sort(),
      symbols: [...allowed.matchAll(/`(\w+)`/g)].map((match) => match[1]).sort(),
      anySymbol: /^any `dom` symbol/.test(allowed),
    });
  }
  return rows;
}

test('the layer table in docs/architecture.doc.jsonl matches tool/architecture.json', () => {
  const { layers } = JSON.parse(read('tool/architecture.json'));
  const names = Object.keys(layers);
  const rows = documentedLayers(read('docs/architecture.doc.jsonl'), names);
  assert.deepEqual([...rows.keys()].sort(), [...names].sort());
  for (const [name, layer] of Object.entries(layers)) {
    const row = rows.get(name);
    assert.deepEqual(row.imports, [...layer.dependsOn].sort(), `${name}: may import`);
    if (row.anySymbol) assert.equal(layer.domSymbols, undefined, `${name}: dom symbols`);
    else assert.deepEqual(row.symbols, [...(layer.domSymbols ?? [])].sort(), `${name}: dom symbols`);
  }
});
