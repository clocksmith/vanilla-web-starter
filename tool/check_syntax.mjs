// Syntax verification for every .mjs file using Node's native V8 parser.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const ROOTS = ['packages', 'example', 'tool'];

function collectScripts(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectScripts(full, out);
    else if (entry.name.endsWith('.mjs') || entry.name.endsWith('.js')) out.push(full);
    else if (/\.(?:[cm]?ts|tsx|jsx)$/.test(entry.name)) {
      throw new Error(`TypeScript and JSX source is not permitted in zero-dep JS starter: ${relative(ROOT, full)}`);
    }
  }
  return out;
}

let checked = 0;
const failures = [];
for (const base of ROOTS) {
  for (const file of collectScripts(join(ROOT, base))) {
    const rel = relative(ROOT, file);
    const code = readFileSync(file, 'utf8');
    // Force module grammar even for .js files inside services/
    const res = spawnSync(process.execPath, ['--input-type=module', '--check'], {
      input: code,
      encoding: 'utf8',
    });
    checked += 1;
    if (res.status !== 0) {
      failures.push(`${rel}: ${(res.stderr || res.stdout || 'syntax error').trim()}`);
    }
  }
}

if (failures.length > 0) {
  for (const msg of failures) console.error(msg);
  process.exit(1);
}
console.log(`Syntax OK (${checked} module file(s) checked).`);
