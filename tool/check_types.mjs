// Keeps the optional declaration mirror in types/ in step with the modules it describes.
// The mirror is never imported by the starter. For every packages/<name>/src/<file>.mjs there must
// be a types/<name>/<file>.d.mts, with no extras, and each pair must export the same value names.
// Type-only exports exist only in the mirror and are not compared. No dependencies: this reads text.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Value names a module or declaration file exports, plus the files it re-exports wholesale. */
export function exportedValues(text) {
  const source = stripComments(text);
  const names = new Set();
  const stars = [];
  for (const match of source.matchAll(/^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(match[1]);
  for (const match of source.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of match[1].split(',')) {
      const item = part.trim();
      if (!item || item.startsWith('type ')) continue;
      names.add(item.split(/\s+as\s+/).pop().trim());
    }
  }
  for (const match of source.matchAll(/^export\s*\*\s*from\s*['"]\.\/([^'"]+)['"]/gm)) stars.push(match[1]);
  return { names: [...names].sort(), stars: stars.sort() };
}

export function checkTypes(root) {
  const problems = [];
  const packagesDir = join(root, 'packages');
  const typesDir = join(root, 'types');
  if (!existsSync(typesDir)) return [`types/ is missing`];
  const packages = readdirSync(packagesDir).filter((name) => existsSync(join(packagesDir, name, 'src'))).sort();
  for (const extra of readdirSync(typesDir, { withFileTypes: true })) {
    if (extra.isDirectory() && !packages.includes(extra.name)) problems.push(`types/${extra.name}/ describes no package`);
  }
  for (const name of packages) {
    const modules = readdirSync(join(packagesDir, name, 'src')).filter((file) => file.endsWith('.mjs')).sort();
    const mirrorDir = join(typesDir, name);
    const mirror = existsSync(mirrorDir) ? readdirSync(mirrorDir).sort() : [];
    for (const file of mirror) {
      if (!file.endsWith('.d.mts')) problems.push(`types/${name}/${file}: only .d.mts declaration files belong in types/`);
      else if (!modules.includes(file.replace(/\.d\.mts$/, '.mjs'))) problems.push(`types/${name}/${file}: no packages/${name}/src/${file.replace(/\.d\.mts$/, '.mjs')}`);
    }
    for (const file of modules) {
      const declared = file.replace(/\.mjs$/, '.d.mts');
      if (!mirror.includes(declared)) {
        problems.push(`types/${name}/${declared} is missing for packages/${name}/src/${file}`);
        continue;
      }
      const actual = exportedValues(readFileSync(join(packagesDir, name, 'src', file), 'utf8'));
      const described = exportedValues(readFileSync(join(mirrorDir, declared), 'utf8'));
      const missing = actual.names.filter((item) => !described.names.includes(item));
      const stale = described.names.filter((item) => !actual.names.includes(item));
      if (missing.length) problems.push(`types/${name}/${declared} does not declare: ${missing.join(', ')}`);
      if (stale.length) problems.push(`types/${name}/${declared} declares values the module does not export: ${stale.join(', ')}`);
      if (actual.stars.join() !== described.stars.join()) problems.push(`types/${name}/${declared} re-exports [${described.stars.join(', ')}], the module re-exports [${actual.stars.join(', ')}]`);
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const problems = checkTypes(root);
  if (problems.length) {
    console.error(`The declaration mirror is out of step with the modules:\n${problems.map((line) => `  ${line}`).join('\n')}\nEdit types/ to match; never change a module to fit its declarations.`);
    process.exit(1);
  }
  console.log('types/ matches the exported values of every package module.');
}
