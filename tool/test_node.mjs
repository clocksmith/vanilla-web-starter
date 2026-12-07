// Auto-discovers and runs Node unit test suites (*.test.mjs files that import 'node:test').
// Adding or replacing app tests in example/test/ requires no changes to tool/.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const TEST_DIRS = ['packages/core/test', 'example/test', 'tool/test'];
const NODE_TEST_IMPORT = /\bfrom\s+['"]node:test['"]/;

function discoverNodeTests() {
  const files = [];
  for (const dir of TEST_DIRS) {
    const absDir = join(REPO_ROOT, dir);
    if (!existsSync(absDir)) continue;
    for (const name of readdirSync(absDir).sort()) {
      if (!name.endsWith('.test.mjs')) continue;
      const absPath = join(absDir, name);
      if (NODE_TEST_IMPORT.test(readFileSync(absPath, 'utf8'))) {
        files.push(join(dir, name).split(sep).join('/'));
      }
    }
  }
  return files;
}

const files = discoverNodeTests();
if (files.length === 0) {
  console.error('No Node unit tests found.');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: REPO_ROOT,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
