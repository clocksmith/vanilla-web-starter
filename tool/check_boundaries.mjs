// Zero-dependency architecture and boundary checker driven by tool/architecture.json.
//
// Parses every source file in pure JavaScript (plus Node's V8 parser for syntax verification),
// checking module imports, package entry encapsulation, layer dependencies, DOM symbol caps,
// imperative markup mutations, platform global leaks, stylesheet ownership, and dependency cycles.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const posix = (p) => p.split(sep).join('/');

const readablePath = (pattern) =>
  pattern.replace(/^\^/, '').replace(/\$$/, '').replaceAll('[^/]+', '*').replaceAll('\\.', '.');

function styleRootMatcher(styleRoots) {
  const patterns = styleRoots.map((styleRoot) => {
    const body = styleRoot
      .split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^/]+');
    return new RegExp(`^${body}/`);
  });
  return (file) => patterns.some((pattern) => pattern.test(file));
}

const FORBIDDEN_MANIFESTS = new Set([
  'package.json',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'node_modules',
]);

// Module imports are checked in the JavaScript itself. A page can also load code or styles by tag,
// or hold them inline, where no other check reads them. This reads ordinary markup; it is a
// reminder for authors, not a defence against hidden URLs.
const LOADING_RELS = new Set(['stylesheet', 'preload', 'modulepreload', 'prefetch', 'manifest']);
const LOADING_TAGS = new Set(['script', 'link', 'iframe', 'base']);

function checkPage(file, html, violations) {
  const markup = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(<script\b(?:"[^"]*"|'[^']*'|[^>"'])*>)[\s\S]*?(?=<\/script)/gi, '$1');
  for (const [tag, name, rest] of markup.matchAll(/<([a-z][\w-]*)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
    const attributes = new Map(
      [...rest.matchAll(/(?<=^|[\s"'])([a-z][a-z-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)].map(
        ([, key, double, single, bare]) => [key.toLowerCase(), (double ?? single ?? bare).trim()],
      ),
    );
    const element = name.toLowerCase();
    if (element === 'style' || attributes.has('style')) {
      violations.push({
        file,
        rule: 'style-ownership',
        message: `${tag} holds styles inline. Place reset and tokens in packages/ui/styles.css.`,
      });
    }
    const handler = [...attributes.keys()].find((key) => /^on[a-z]+$/.test(key));
    // A script with any other type, such as application/json, is a data block, not code. An import
    // map changes what modules load.
    const type = attributes.get('type')?.toLowerCase() ?? '';
    const runs = element === 'script' && /^$|^module$|^importmap$|^speculationrules$|javascript$/.test(type);
    if (handler || (runs && !attributes.has('src'))) {
      violations.push({
        file,
        rule: 'inline-code',
        message: `${tag} holds code inline${handler ? ` in "${handler}"` : ''}, where the module checks cannot read it. Move it to a .mjs file.`,
      });
    }
    if (!LOADING_TAGS.has(element)) continue;
    if (element === 'link') {
      const rels = (attributes.get('rel') ?? '').toLowerCase().split(/\s+/);
      if (!rels.some((rel) => LOADING_RELS.has(rel))) continue;
    }
    const url = attributes.get(element === 'link' || element === 'base' ? 'href' : 'src') ?? '';
    if (/^(?:https?:)?\/\//i.test(url)) {
      violations.push({
        file,
        rule: 'external-code',
        message: `${tag} loads code or styles from another site. Keep every dependency in this repository.`,
      });
    }
  }
}

function checkNoPackageManifests(root, violations) {
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (entry.name === '.git') continue;
      const full = join(dir, entry.name);
      const rel = posix(relative(root, full));
      if (FORBIDDEN_MANIFESTS.has(entry.name)) {
        violations.push({
          file: rel,
          rule: 'no-package-json',
          message: `Manifest or dependency directory "${rel}" is forbidden in a zero-dependency vanilla JS repository.`,
        });
        continue;
      }
      if (entry.isFile() && entry.name.endsWith('.html')) checkPage(rel, readFileSync(full, 'utf8'), violations);
      if (entry.isDirectory() && !entry.isSymbolicLink()) walk(full);
    }
  };
  walk(root);
}

function listSourceFiles(root, sourceRoot, extensions, violations, styleRoots = [], styleFiles = []) {
  const files = [];
  const ownsStyles = styleRootMatcher(styleRoots);
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      const rel = posix(relative(root, full));
      const info = lstatSync(full);
      if (info.isSymbolicLink()) {
        violations.push({
          file: rel,
          rule: 'symlink',
          message: 'Source symlinks are rejected, not followed.',
        });
      } else if (info.isDirectory()) {
        walk(full);
      } else if (name.endsWith('.css')) {
        if (ownsStyles(rel)) styleFiles.push(rel);
        else
          violations.push({
            file: rel,
            rule: 'style-ownership',
            message: `A stylesheet may live only under: ${styleRoots.join(', ')}. Shared styles belong in packages/ui; styles for an app-owned control sit beside it in a controls folder.`,
          });
      } else if (extensions.some((extension) => name.endsWith(extension))) {
        files.push(rel);
      }
    }
  };
  const start = join(root, sourceRoot);
  if (existsSync(start)) walk(start);
  else
    violations.push({
      file: sourceRoot,
      rule: 'missing-root',
      message: 'Declared source root does not exist.',
    });
  return files;
}

function layerOf(file, policy) {
  const matches = Object.entries(policy.layers)
    .filter(([, layer]) => layer.paths.some((pattern) => new RegExp(pattern).test(file)))
    .map(([name]) => name);
  return matches.length === 1 ? matches[0] : matches.length === 0 ? null : matches;
}

// ---------------------------------------------------------------------------------------------
// Pure-JS Tokenizer

const REGEX_PREV_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'in',
  'of',
  'instanceof',
  'typeof',
  'void',
  'delete',
  'await',
  'yield',
  'export',
  'default',
  'else',
  'do',
  'new',
]);

const REGEX_PREV_PUNCTS = new Set([
  '(',
  '[',
  '{',
  ',',
  ';',
  ':',
  '=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '**=',
  '??=',
  '||=',
  '&&=',
  '&=',
  '|=',
  '^=',
  '<<=',
  '>>=',
  '>>>=',
  '?',
  '!',
  '~',
  '+',
  '-',
  '*',
  '/',
  '%',
  '**',
  '<',
  '>',
  '<=',
  '>=',
  '==',
  '!=',
  '===',
  '!==',
  '&',
  '|',
  '^',
  '&&',
  '||',
  '??',
  '=>',
  '...',
]);

function canStartRegex(prev) {
  if (!prev) return true;
  if (prev.type === 'punct') return REGEX_PREV_PUNCTS.has(prev.value);
  if (prev.type === 'id') return REGEX_PREV_KEYWORDS.has(prev.value);
  if (prev.type === 'tpl_head' || prev.type === 'tpl_mid') return true;
  return false;
}

const THREE_CHAR_OP = new Set(['===', '!==', '>>>', '**=', '<<=', '>>=', '&&=', '||=', '??=', '...']);
const TWO_CHAR_OP = new Set([
  '=>',
  '?.',
  '??',
  '&&',
  '||',
  '==',
  '!=',
  '<=',
  '>=',
  '++',
  '--',
  '**',
  '<<',
  '>>',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
]);

function tokenizeJs(code) {
  const tokens = [];
  const tplStack = [];
  const n = code.length;
  let i = 0;

  const prevToken = () => (tokens.length > 0 ? tokens[tokens.length - 1] : null);

  const readTemplateChunk = (isHead) => {
    let raw = '';
    while (i < n) {
      const ch = code[i];
      if (ch === '\\') {
        raw += code.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '`') {
        i += 1;
        tokens.push({
          type: isHead ? 'tpl_full' : 'tpl_tail',
          value: raw,
          literal: isHead ? raw : undefined,
        });
        return;
      }
      if (ch === '$' && code[i + 1] === '{') {
        i += 2;
        tokens.push({ type: isHead ? 'tpl_head' : 'tpl_mid', value: raw });
        tplStack.push(0);
        return;
      }
      raw += ch;
      i += 1;
    }
    throw new Error('Unterminated template literal');
  };

  while (i < n) {
    const ch = code[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }
    // Line comment
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i += 1;
      continue;
    }
    // Block comment
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      const close = code.indexOf('*/', i);
      if (close === -1) throw new Error('Unterminated block comment');
      i = close + 2;
      continue;
    }
    // Template resume on `}` matching active interpolation brace depth 0
    if (ch === '}' && tplStack.length > 0 && tplStack[tplStack.length - 1] === 0) {
      tplStack.pop();
      i += 1;
      readTemplateChunk(false);
      continue;
    }
    // Track braces inside template interpolation
    if (ch === '{' && tplStack.length > 0) {
      tplStack[tplStack.length - 1] += 1;
      tokens.push({ type: 'punct', value: '{' });
      i += 1;
      continue;
    }
    if (ch === '}' && tplStack.length > 0) {
      tplStack[tplStack.length - 1] -= 1;
      tokens.push({ type: 'punct', value: '}' });
      i += 1;
      continue;
    }
    // String literal
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i += 1;
      let val = '';
      let closed = false;
      while (i < n) {
        const c = code[i];
        if (c === '\\') {
          const next = code[i + 1];
          if (next === 'n') val += '\n';
          else if (next === 'r') val += '\r';
          else if (next === 't') val += '\t';
          else val += next ?? '';
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          closed = true;
          break;
        }
        val += c;
        i += 1;
      }
      if (!closed) throw new Error('Unterminated string literal');
      tokens.push({ type: 'str', value: val });
      continue;
    }
    // Template literal start
    if (ch === '`') {
      i += 1;
      readTemplateChunk(true);
      continue;
    }
    // Regex literal
    if (ch === '/' && canStartRegex(prevToken())) {
      i += 1;
      let inClass = false;
      let body = '';
      let closed = false;
      while (i < n) {
        const c = code[i];
        if (c === '\\') {
          body += code.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) {
          i += 1;
          closed = true;
          break;
        } else if (c === '\n') {
          break;
        }
        body += c;
        i += 1;
      }
      if (!closed) throw new Error('Unterminated regular expression');
      while (i < n && /[a-zA-Z]/.test(code[i])) i += 1;
      tokens.push({ type: 'regex', value: body });
      continue;
    }
    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] ?? ''))) {
      const start = i;
      while (i < n && /[0-9a-zA-Z_.]/.test(code[i])) {
        if ((code[i] === 'e' || code[i] === 'E') && (code[i + 1] === '+' || code[i + 1] === '-')) {
          i += 2;
        } else {
          i += 1;
        }
      }
      tokens.push({ type: 'num', value: code.slice(start, i) });
      continue;
    }
    // Identifiers / keywords
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      while (i < n && /[a-zA-Z0-9_$]/.test(code[i])) i += 1;
      tokens.push({ type: 'id', value: code.slice(start, i) });
      continue;
    }
    // Multi-char operators
    const four = code.slice(i, i + 4);
    if (four === '>>>=') {
      tokens.push({ type: 'punct', value: four });
      i += 4;
      continue;
    }
    const three = code.slice(i, i + 3);
    if (THREE_CHAR_OP.has(three)) {
      tokens.push({ type: 'punct', value: three });
      i += 3;
      continue;
    }
    const two = code.slice(i, i + 2);
    if (TWO_CHAR_OP.has(two)) {
      tokens.push({ type: 'punct', value: two });
      i += 2;
      continue;
    }
    tokens.push({ type: 'punct', value: ch });
    i += 1;
  }
  return tokens;
}

const isStringLiteralToken = (tok) => tok?.type === 'str' || tok?.type === 'tpl_full';
const literalTokenValue = (tok) => (isStringLiteralToken(tok) ? tok.value : null);

function isBlockKeywordId(tok) {
  return (
    tok?.type === 'id' &&
    ['if', 'else', 'for', 'while', 'do', 'try', 'catch', 'finally', 'switch', 'with'].includes(
      tok.value,
    )
  );
}

/** Collects binding names and token indices from a pattern starting at `idx`, stopping before `stopValues`. */
function readBindingPattern(tokens, idx, stopValues) {
  const names = [];
  const indices = [];
  let i = idx;
  const syntax = (t) => t?.type === 'punct' || t?.type === 'id' ? t.value : undefined;
  const value = () => syntax(tokens[i]);

  // Skip an initializer or a computed key without recording its references as bindings.
  function skipExpression(stops) {
    const stack = [];
    while (i < tokens.length) {
      const t = tokens[i];
      if (stack.length === 0 && stops.includes(syntax(t))) break;
      if (t.type === 'tpl_head' || t.type === 'tpl_mid') {
        if (t.type === 'tpl_head') stack.push('template');
      } else if (t.type === 'tpl_tail') {
        if (stack.at(-1) === 'template') stack.pop();
      } else if (t.type === 'punct' && ['(', '[', '{'].includes(t.value)) {
        stack.push({ '(': ')', '[': ']', '{': '}' }[t.value]);
      } else if (t.type === 'punct' && stack.at(-1) === t.value) {
        stack.pop();
      }
      i += 1;
    }
  }

  function binding(stops) {
    if (value() === '...') i += 1;
    if (value() === '{' || value() === '[') {
      const object = value() === '{';
      const close = object ? '}' : ']';
      i += 1;
      while (i < tokens.length && value() !== close) {
        if (value() === ',') {
          i += 1;
          continue;
        }
        if (object && value() === '[') {
          i += 1;
          skipExpression([']']);
          i += 1; // computed key ends here; only the value is a binding
          if (value() === ':') i += 1;
        } else if (object && syntax(tokens[i + 1]) === ':') {
          i += 2; // literal property key and colon
        }
        binding([',', close]);
        if (value() !== ',' && value() !== close) break;
      }
      if (value() === close) i += 1;
    } else if (tokens[i]?.type === 'id') {
      names.push(value());
      indices.push(i);
      i += 1;
    } else {
      // Syntax validation happens before this pass. Keep scanning defensively.
      i += 1;
    }
    if (value() === '=' && !stops.includes('=')) {
      i += 1;
      skipExpression(stops);
    }
  }

  while (i < tokens.length && !stopValues.includes(value())) {
    binding([...stopValues, ',']);
    if (value() !== ',' || stopValues.includes(',')) break;
    i += 1;
  }
  return { names, indices, nextIdx: i };
}

const ASSIGN_OPS = new Set([
  '=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '**=',
  '??=',
  '||=',
  '&&=',
  '&=',
  '|=',
  '^=',
]);
const FORBIDDEN_MUTATION_PROPS = new Set(['innerHTML', 'outerHTML', 'className', 'cssText', 'style']);
const FORBIDDEN_MARKUP_CALLS = new Set([
  'insertAdjacentHTML',
  'setHTMLUnsafe',
  'createElement',
  'createElementNS',
  'replaceWith',
]);
// `node.onclick = f` keeps a listener that no Scope removes. Common names only, so that ordinary
// fields such as `options.once` are not caught.
const HANDLER_PROPERTY =
  /^on(?:click|change|input|submit|focus|blur|load|error|message|scroll|resize|(?:key|mouse|pointer|touch|drag)[a-z]+)$/;

function analyzeModule(tokens) {
  const specifiers = [];
  const moduleReferences = [];
  const unresolvable = [];
  const domMutations = [];
  const unboundIdentifiers = [];
  let addsListener = false;

  const bindingIndices = new Set();
  const topScope = new Set();

  const recordModule = (specifier, kind, names = [], hasWildcardOrDefault = false) => {
    specifiers.push(specifier);
    moduleReferences.push({ specifier, kind, names, hasWildcardOrDefault });
  };

  // Pass 1: parse static imports/exports and record import binding indices & top-level declarations
  let braceDepth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.type === 'punct') {
      if (t.value === '{') braceDepth += 1;
      else if (t.value === '}') braceDepth -= 1;
      continue;
    }

    if (braceDepth === 0 && t.type === 'id' && t.value === 'import') {
      // Check dynamic import(`import(...)`) vs static import
      if (tokens[i + 1]?.value === '(') continue;
      if (tokens[i + 1]?.value === '.' && tokens[i + 2]?.value === 'meta') continue;

      if (isStringLiteralToken(tokens[i + 1])) {
        recordModule(tokens[i + 1].value, 'import', [], true);
        i += 1;
        continue;
      }

      const names = [];
      let hasWildcardOrDefault = false;
      let j = i + 1;
      while (j < tokens.length && tokens[j].value !== 'from' && tokens[j].value !== ';') {
        const cur = tokens[j];
        if (cur.value === '*') {
          hasWildcardOrDefault = true;
          if (tokens[j + 1]?.value === 'as' && tokens[j + 2]?.type === 'id') {
            topScope.add(tokens[j + 2].value);
            bindingIndices.add(j + 2);
            j += 2;
          }
        } else if (cur.value === '{') {
          j += 1;
          while (j < tokens.length && tokens[j].value !== '}') {
            if (tokens[j].type === 'id') {
              const importedName = tokens[j].value;
              names.push(importedName);
              if (tokens[j + 1]?.value === 'as' && tokens[j + 2]?.type === 'id') {
                topScope.add(tokens[j + 2].value);
                bindingIndices.add(j + 2);
                j += 2;
              } else {
                topScope.add(importedName);
                bindingIndices.add(j);
              }
            }
            j += 1;
          }
        } else if (cur.type === 'id' && cur.value !== 'as' && cur.value !== 'type') {
          hasWildcardOrDefault = true;
          topScope.add(cur.value);
          bindingIndices.add(j);
        }
        j += 1;
      }
      if (tokens[j]?.value === 'from' && isStringLiteralToken(tokens[j + 1])) {
        recordModule(tokens[j + 1].value, 'import', names, hasWildcardOrDefault);
        i = j + 1;
      }
      continue;
    }

    if (braceDepth === 0 && t.type === 'id' && t.value === 'export') {
      const next = tokens[i + 1];
      if (!next) continue;
      if (next.value === '*') {
        if (tokens[i + 2]?.value === 'as' && tokens[i + 4]?.value === 'from' && isStringLiteralToken(tokens[i + 5])) {
          recordModule(tokens[i + 5].value, 'export-named', [], true);
          i += 5;
        } else if (tokens[i + 2]?.value === 'from' && isStringLiteralToken(tokens[i + 3])) {
          recordModule(tokens[i + 3].value, 'export-all', [], true);
          i += 3;
        }
        continue;
      }
      if (next.value === '{') {
        let j = i + 2;
        const names = [];
        while (j < tokens.length && tokens[j].value !== '}') {
          if (tokens[j].type === 'id') {
            names.push(tokens[j].value);
            if (tokens[j + 1]?.value === 'as') j += 2;
          }
          j += 1;
        }
        if (tokens[j]?.value === '}' && tokens[j + 1]?.value === 'from' && isStringLiteralToken(tokens[j + 2])) {
          recordModule(tokens[j + 2].value, 'export-named', names, false);
          i = j + 2;
        }
      }
    }
  }

  // Pass 2: dynamic import(), require(), DOM mutations, and block-scoped bindings
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const prev = tokens[i - 1];
    const isPropertyAccess = prev?.value === '.' || prev?.value === '?.';

    // dynamic import(...)
    if (!isPropertyAccess && t.type === 'id' && t.value === 'import' && tokens[i + 1]?.value === '(') {
      const arg = tokens[i + 2];
      if (isStringLiteralToken(arg) && tokens[i + 3]?.value === ')') {
        recordModule(arg.value, 'dynamic-import', [], true);
      } else {
        unresolvable.push('dynamic import');
      }
    }

    // require(...)
    if (
      !isPropertyAccess &&
      t.type === 'id' &&
      t.value === 'require' &&
      tokens[i + 1]?.value === '(' &&
      prev?.value !== 'function'
    ) {
      const arg = tokens[i + 2];
      if (isStringLiteralToken(arg) && tokens[i + 3]?.value === ')') {
        recordModule(arg.value, 'require', [], true);
      } else {
        unresolvable.push('require');
      }
    }

    // The same assignment spelled with a string key: node['innerHTML'] = value
    if (
      t.type === 'punct' &&
      t.value === '[' &&
      FORBIDDEN_MUTATION_PROPS.has(literalTokenValue(tokens[i + 1])) &&
      tokens[i + 2]?.value === ']' &&
      ASSIGN_OPS.has(tokens[i + 3]?.value)
    ) {
      domMutations.push(tokens[i + 1].value);
    }

    // DOM mutations: member assignment or forbidden method calls
    if (t.type === 'punct' && (t.value === '.' || t.value === '?.') && tokens[i + 1]?.type === 'id') {
      const prop = tokens[i + 1].value;
      const afterProp = tokens[i + 2];
      // An abort signal is not a page object: domain code may stop its own work on one.
      const onAbort = afterProp?.value === '(' && literalTokenValue(tokens[i + 3]) === 'abort';
      if (prop === 'addEventListener' && !onAbort) addsListener = true;
      if (HANDLER_PROPERTY.test(prop) && ASSIGN_OPS.has(afterProp?.value)) addsListener = true;
      if (FORBIDDEN_MARKUP_CALLS.has(prop) && afterProp?.value === '(') {
        domMutations.push(`${prop}()`);
      } else if (
        (prop === 'setAttribute' || prop === 'removeAttribute') &&
        afterProp?.value === '('
      ) {
        const attr = literalTokenValue(tokens[i + 3])?.toLowerCase();
        if (attr === 'style' || attr === 'class') domMutations.push(`${prop}('${attr}')`);
      } else if (prop === 'classList' && afterProp?.value === '.' && tokens[i + 3]?.type === 'id') {
        const method = tokens[i + 3].value;
        if (tokens[i + 4]?.value === '(') domMutations.push(`classList.${method}()`);
      } else if (prop === 'style') {
        if (afterProp && ASSIGN_OPS.has(afterProp.value)) {
          domMutations.push('style');
        } else if (afterProp?.value === '.' && tokens[i + 3]?.type === 'id') {
          const styleProp = tokens[i + 3].value;
          const afterStyleProp = tokens[i + 4];
          if (
            (styleProp === 'setProperty' || styleProp === 'removeProperty') &&
            afterStyleProp?.value === '('
          ) {
            domMutations.push(`style.${styleProp}()`);
          } else if (afterStyleProp && ASSIGN_OPS.has(afterStyleProp.value)) {
            domMutations.push(`style.${styleProp}`);
          }
        }
      } else if (FORBIDDEN_MUTATION_PROPS.has(prop) && afterProp && ASSIGN_OPS.has(afterProp.value)) {
        domMutations.push(prop);
      }
    }
  }

  // Pass 3: Lexical scope construction + unbound identifier check
  const punct = (token, value) => token?.type === 'punct' && token.value === value;

  // Pair parentheses cleanly to detect arrow functions `(a, b) =>`
  const matchingParen = new Map();
  const parenStack = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (punct(tokens[i], '(')) parenStack.push(i);
    else if (punct(tokens[i], ')') && parenStack.length > 0) {
      const open = parenStack.pop();
      matchingParen.set(open, i);
      matchingParen.set(i, open);
    }
  }

  // Scan once collecting declarations per block and marking binding tokens
  const pushExprScopeIdx = new Map(); // arrow `=>` token index -> scope names for expression arrows

  // Pre-scan `{`..`}` matching
  const matchingBrace = new Map();
  const braceArr = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (punct(tokens[i], '{') || tokens[i].type === 'tpl_head' || tokens[i].type === 'tpl_mid') {
      braceArr.push(i);
    } else if (
      (punct(tokens[i], '}') || tokens[i].type === 'tpl_tail') &&
      braceArr.length > 0
    ) {
      const open = braceArr.pop();
      matchingBrace.set(open, i);
      matchingBrace.set(i, open);
    }
  }

  const funcScopeNamesForBrace = new Map(); // `{` token idx -> Set<string> of parameter / fn names
  const blockScopeNamesForBrace = new Map(); // `{` token idx -> Set<string> of block declarations (for, catch, block let/const/fn/class)

  function getBlockSet(braceIdx) {
    let s = blockScopeNamesForBrace.get(braceIdx);
    if (!s) {
      s = new Set();
      blockScopeNamesForBrace.set(braceIdx, s);
    }
    return s;
  }

  function collectVariableStmt(startIdx, scopeSet) {
    let i = startIdx;
    while (i < tokens.length) {
      const { names, indices, nextIdx } = readBindingPattern(tokens, i, ['=', ',', ';', 'in', 'of']);
      for (const n of names) scopeSet.add(n);
      for (const k of indices) bindingIndices.add(k);
      i = nextIdx;
      if (tokens[i]?.value === '=') {
        // skip initializer expression at depth 0 until `,` or `;`
        let d = 0;
        i += 1;
        while (i < tokens.length) {
          const v = tokens[i].type === 'punct' ? tokens[i].value : undefined;
          if (v === '(' || v === '[' || v === '{' || tokens[i].type === 'tpl_head') d += 1;
          else if (v === ')' || v === ']' || v === '}' || tokens[i].type === 'tpl_tail') {
            if (d === 0) break;
            d -= 1;
          } else if (d === 0 && (v === ',' || v === ';')) break;
          i += 1;
        }
      }
      if (tokens[i]?.value === ',') {
        i += 1;
        continue;
      }
      break;
    }
    return i;
  }

  const scanBraceStack = [-1];
  const fnBoundaryStack = [-1]; // braceIdx of enclosing function/module for `var` hoisting

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const prev = tokens[i - 1];

    if (punct(t, '{') || t.type === 'tpl_head' || t.type === 'tpl_mid') {
      scanBraceStack.push(i);
      continue;
    }
    if (punct(t, '}') || t.type === 'tpl_tail') {
      if (fnBoundaryStack[fnBoundaryStack.length - 1] === matchingBrace.get(i)) {
        fnBoundaryStack.pop();
      }
      scanBraceStack.pop();
      continue;
    }

    const activeBlockIdx = scanBraceStack[scanBraceStack.length - 1];
    const activeFnIdx = fnBoundaryStack[fnBoundaryStack.length - 1];

    // `function foo(...) { ... }` or `function (...) { ... }`
    if (t.type === 'id' && t.value === 'function' && prev?.value !== '.') {
      let j = i + 1;
      if (tokens[j]?.value === '*') j += 1;
      let fnName = null;
      if (tokens[j]?.type === 'id') {
        fnName = tokens[j].value;
        // Function declaration adds name to enclosing block, expression to its own body
        const isDecl = !prev || ['export', 'default', ';', '{', '}'].includes(prev.value);
        if (isDecl) getBlockSet(activeBlockIdx).add(fnName);
        bindingIndices.add(j);
        j += 1;
      }
      if (tokens[j]?.value === '(') {
        const closeParen = matchingParen.get(j);
        if (closeParen !== undefined && tokens[closeParen + 1]?.value === '{') {
          const bodyBrace = closeParen + 1;
          const fnSet = funcScopeNamesForBrace.get(bodyBrace) ?? new Set();
          if (fnName) fnSet.add(fnName);
          const { names, indices } = readBindingPattern(tokens, j + 1, [')']);
          for (const n of names) fnSet.add(n);
          for (const k of indices) bindingIndices.add(k);
          funcScopeNamesForBrace.set(bodyBrace, fnSet);
          fnBoundaryStack.push(bodyBrace);
        }
      }
      continue;
    }

    // Class declaration / expression
    if (t.type === 'id' && t.value === 'class' && prev?.value !== '.' && tokens[i + 1]?.type === 'id') {
      getBlockSet(activeBlockIdx).add(tokens[i + 1].value);
      bindingIndices.add(i + 1);
      continue;
    }

    // Arrow functions: `(params) => ...` or `param => ...`
    if (punct(t, '=>')) {
      let paramNames = [];
      if (punct(prev, ')')) {
        const openParen = matchingParen.get(i - 1);
        if (openParen !== undefined) {
          const res = readBindingPattern(tokens, openParen + 1, [')']);
          paramNames = res.names;
          for (const k of res.indices) bindingIndices.add(k);
        }
      } else if (prev?.type === 'id') {
        paramNames = [prev.value];
        bindingIndices.add(i - 1);
      }
      if (tokens[i + 1]?.value === '{') {
        const bodyBrace = i + 1;
        const fnSet = funcScopeNamesForBrace.get(bodyBrace) ?? new Set();
        for (const n of paramNames) fnSet.add(n);
        funcScopeNamesForBrace.set(bodyBrace, fnSet);
        fnBoundaryStack.push(bodyBrace);
      } else {
        pushExprScopeIdx.set(i, new Set(paramNames));
      }
      continue;
    }

    // Method shorthand in object/class: `foo(params) { ... }` (excluding control flow like `if (...) {`, `catch (e) {`)
    if (
      punct(t, '(') &&
      prev?.type === 'id' &&
      !isBlockKeywordId(prev) &&
      tokens[i - 2]?.value !== 'function' &&
      !['return', 'throw', 'await', 'yield', 'new', 'typeof', 'void', 'delete'].includes(prev.value)
    ) {
      const closeParen = matchingParen.get(i);
      if (closeParen !== undefined && tokens[closeParen + 1]?.value === '{') {
        const bodyBrace = closeParen + 1;
        // Ensure this isn't an `export`/`const` call like `foo() {` — method declarations always live inside `{ ... }` or class
        if (activeBlockIdx !== -1) {
          const fnSet = funcScopeNamesForBrace.get(bodyBrace) ?? new Set();
          const { names, indices } = readBindingPattern(tokens, i + 1, [')']);
          for (const n of names) fnSet.add(n);
          for (const k of indices) bindingIndices.add(k);
          funcScopeNamesForBrace.set(bodyBrace, fnSet);
          fnBoundaryStack.push(bodyBrace);
        }
      }
    }

    // `catch (err) { ... }`
    if (t.type === 'id' && t.value === 'catch' && tokens[i + 1]?.value === '(') {
      const closeParen = matchingParen.get(i + 1);
      if (closeParen !== undefined && tokens[closeParen + 1]?.value === '{') {
        const catchSet = getBlockSet(closeParen + 1);
        const { names, indices } = readBindingPattern(tokens, i + 2, [')']);
        for (const n of names) catchSet.add(n);
        for (const k of indices) bindingIndices.add(k);
      }
      continue;
    }

    // `for (const/let/var x ...)`
    if (t.type === 'id' && t.value === 'for' && tokens[i + 1]?.value === '(') {
      const closeParen = matchingParen.get(i + 1);
      const decl = tokens[i + 2];
      if (
        closeParen !== undefined &&
        decl?.type === 'id' &&
        (decl.value === 'const' || decl.value === 'let' || decl.value === 'var')
      ) {
        const targetBrace =
          decl.value === 'var'
            ? activeFnIdx
            : tokens[closeParen + 1]?.value === '{'
              ? closeParen + 1
              : activeBlockIdx;
        const set = targetBrace === activeFnIdx && targetBrace === -1 ? topScope : getBlockSet(targetBrace);
        collectVariableStmt(i + 3, set);
      }
      continue;
    }

    // `const`, `let`, `var`
    if (
      t.type === 'id' &&
      (t.value === 'const' || t.value === 'let' || t.value === 'var') &&
      prev?.value !== '.' &&
      prev?.value !== 'for' &&
      tokens[i + 1]?.value !== ':'
    ) {
      // Check not an object key `{ const: 1 }`
      const targetIdx = t.value === 'var' ? activeFnIdx : activeBlockIdx;
      const set = targetIdx === -1 ? topScope : getBlockSet(targetIdx);
      collectVariableStmt(i + 1, set);
    }
  }

  // Final pass: walk tokens tracking active scopes and collect unbound identifiers
  const activeScopes = [topScope];

  // Walk with simple expression-arrow depth stack
  const exprArrows = []; // { braceDepth, parenDepth, bracketDepth, scopeSet }
  let dBrace = 0;
  let dParen = 0;
  let dBracket = 0;

  const isBound = (name) => {
    for (let s = activeScopes.length - 1; s >= 0; s -= 1) {
      if (activeScopes[s].has(name)) return true;
    }
    for (let s = exprArrows.length - 1; s >= 0; s -= 1) {
      if (exprArrows[s].scopeSet.has(name)) return true;
    }
    return false;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const prev = tokens[i - 1];
    const next = tokens[i + 1];

    // Pop any finished expression-arrow scope when returning to its closing delimiter at same nesting
    while (exprArrows.length > 0) {
      const top = exprArrows[exprArrows.length - 1];
      if (
        dBrace < top.braceDepth ||
        dParen < top.parenDepth ||
        dBracket < top.bracketDepth ||
        (dBrace === top.braceDepth &&
          dParen === top.parenDepth &&
          dBracket === top.bracketDepth &&
          (punct(t, ';') || punct(t, ',') || punct(t, ')') || punct(t, ']') || punct(t, '}')))
      ) {
        exprArrows.pop();
      } else {
        break;
      }
    }

    if (punct(t, '(')) dParen += 1;
    else if (punct(t, ')')) dParen -= 1;
    else if (punct(t, '[')) dBracket += 1;
    else if (punct(t, ']')) dBracket -= 1;

    if (punct(t, '{') || t.type === 'tpl_head' || t.type === 'tpl_mid') {
      dBrace += 1;
      const merged = new Set();
      const fnSet = funcScopeNamesForBrace.get(i);
      const blkSet = blockScopeNamesForBrace.get(i);
      if (fnSet) for (const n of fnSet) merged.add(n);
      if (blkSet) for (const n of blkSet) merged.add(n);
      activeScopes.push(merged);
      continue;
    }

    if (punct(t, '}') || t.type === 'tpl_tail') {
      dBrace -= 1;
      if (activeScopes.length > 1) {
        activeScopes.pop();
      }
      continue;
    }

    if (punct(t, '=>') && pushExprScopeIdx.has(i)) {
      exprArrows.push({
        braceDepth: dBrace,
        parenDepth: dParen,
        bracketDepth: dBracket,
        scopeSet: pushExprScopeIdx.get(i),
      });
      continue;
    }

    if (t.type !== 'id') continue;
    if (bindingIndices.has(i)) continue;
    if (punct(prev, '.') || punct(prev, '?.')) continue;
    // Object property key: `{ foo: 1 }` or `{ ..., foo: 1 }` or method `{ foo() {} }`
    // A call after `{` or `,` looks the same up to `)`; only a method goes on with a body.
    const isMethod = next?.value === '(' && tokens[matchingParen.get(i + 1) + 1]?.value === '{';
    if ((prev?.value === '{' || prev?.value === ',') && (next?.value === ':' || isMethod)) continue;
    // `import` / `export` specifier identifiers inside `{ ... } from '...'`
    if (prev?.value === 'as') continue;

    if (!isBound(t.value)) {
      unboundIdentifiers.push(t.value);
    }
  }

  return {
    specifiers,
    moduleReferences,
    unresolvable,
    domMutations,
    unboundIdentifiers,
    addsListener,
  };
}

// V8's verdict on a module's syntax depends only on its text, so each distinct source costs one
// Node process per run. Maps source text to null when it is valid, or to the checker's output.
const syntaxVerdicts = new Map();

function syntaxFailure(code) {
  if (syntaxVerdicts.has(code)) return syntaxVerdicts.get(code);
  const syntax = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: code,
    encoding: 'utf8',
  });
  const failure = syntax.status === 0 ? null : syntax.stderr || syntax.stdout || '';
  // A process that never ran says nothing about the source, so only a real exit is remembered.
  if (typeof syntax.status === 'number') syntaxVerdicts.set(code, failure);
  return failure;
}

/** Validates JS module syntax with V8 and extracts imports, DOM mutations, and unbound globals. */
export function inspectSource(code, file) {
  const failure = syntaxFailure(code);
  if (failure !== null) {
    throw new Error((failure || `Syntax error in ${file}`).trim());
  }
  const tokens = tokenizeJs(code);
  return analyzeModule(tokens);
}

// ---------------------------------------------------------------------------------------------
// Policy enforcement

function resolveRelative(root, fromFile, specifier, extensions) {
  const base = posix(relative(root, resolve(root, dirname(fromFile), specifier)));
  const candidates = [base];
  const extMatch = /\.[cm]?js$/.test(base);
  if (!extMatch && !base.endsWith('.css')) {
    for (const e of extensions) candidates.push(`${base}${e}`);
    for (const e of extensions) candidates.push(`${base}/index${e}`);
  }
  for (const candidate of candidates) {
    const full = join(root, candidate);
    if (existsSync(full) && statSync(full).isFile()) return candidate;
  }
  return null;
}

function packageOwnerOf(file) {
  const match = /^(packages\/[^/]+|example)\//.exec(file);
  return match ? match[1] : null;
}

const featureOf = (file) => /\/features\/([^/]+)\//.exec(file)?.[1] ?? null;

function findCycle(graph) {
  const state = new Map();
  const stack = [];
  const visit = (file) => {
    state.set(file, 'open');
    stack.push(file);
    for (const next of graph.get(file) ?? []) {
      if (state.get(next) === 'open') return [...stack.slice(stack.indexOf(next)), next];
      if (!state.has(next)) {
        const cycle = visit(next);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    state.set(file, 'done');
    return null;
  };
  for (const file of [...graph.keys()].sort()) {
    if (!state.has(file)) {
      const cycle = visit(file);
      if (cycle) return cycle;
    }
  }
  return null;
}

function describeLayers(file, policy) {
  const sourceRoot = policy.sourceRoots.find((candidate) => file.startsWith(`${candidate}/`));
  const rows = Object.entries(policy.layers)
    .map(([name, layer]) => ({
      name,
      paths: layer.paths.map(readablePath).filter((p) => p.startsWith(`${sourceRoot}/`)),
      description: layer.description ?? '',
    }))
    .filter((row) => row.paths.length > 0);
  const width = rows.length > 0 ? Math.max(...rows.map((row) => row.name.length)) : 12;
  return rows
    .map(
      (row) =>
        `    ${row.name.padEnd(width)}  ${row.paths.join(' or ')}${row.description ? `  (${row.description})` : ''}`,
    )
    .join('\n');
}

function platformHint(name, layer) {
  if (['setTimeout', 'setInterval', 'requestAnimationFrame'].includes(name))
    return ' Timers belong to a Scope: `scope.timeout`, `scope.interval` or `scope.raf`.';
  if (!layer.markup) return '';
  if (name === 'document')
    return ' Reach the document through an element you already hold: `element.ownerDocument`, or `element.getRootNode()` when shadow roots matter.';
  if (name === 'window' || name === 'globalThis' || name === 'self')
    return ' Reach the window through an element you already hold: `element.ownerDocument.defaultView`.';
  return '';
}

/** Returns every violation of `policy` under `root`. An empty list means the tree conforms. */
export function checkArchitecture({ root, policy }) {
  const violations = [];
  const styleRoots = policy.styleRoots ?? [];
  const styleFiles = [];
  const report = (file, rule, message) => violations.push({ file, rule, message });

  checkNoPackageManifests(root, violations);

  const files = policy.sourceRoots.flatMap((sourceRoot) =>
    listSourceFiles(root, sourceRoot, policy.extensions, violations, styleRoots, styleFiles),
  );
  const fileSet = new Set(files);
  const styleSet = new Set(styleFiles);
  const publicEntriesByPkg = policy.publicEntries ?? {};
  const graph = new Map();

  for (const file of files) {
    const layerName = layerOf(file, policy);
    if (layerName === null) {
      report(
        file,
        'unclassified',
        `File is under a checked root but belongs to no layer. Move it into the folder of the layer that fits:\n${describeLayers(file, policy)}`,
      );
      continue;
    }
    if (Array.isArray(layerName)) {
      report(file, 'unclassified', `File matches more than one layer: ${layerName.join(', ')}.`);
      continue;
    }
    const layer = policy.layers[layerName];
    let facts;
    try {
      facts = inspectSource(readFileSync(join(root, file), 'utf8'), file);
    } catch (error) {
      report(file, 'parse', `Could not parse: ${error.message}`);
      continue;
    }
    const edges = new Set();
    graph.set(file, edges);

    for (const kind of facts.unresolvable) {
      report(file, 'unresolvable-import', `A ${kind} with a computed path cannot be checked.`);
    }

    for (const ref of facts.moduleReferences) {
      const { specifier, kind, names, hasWildcardOrDefault } = ref;
      if (!specifier.startsWith('.')) {
        if (!layer.packages.includes(specifier)) {
          report(
            file,
            'external-package',
            `${layerName} may not import "${specifier}". Zero external or bare package imports are allowed.`,
          );
        }
        continue;
      }

      const target = resolveRelative(root, file, specifier, policy.extensions);
      if (target === null) {
        report(
          file,
          'missing-dependency',
          `Relative import "${specifier}" does not resolve to a file.`,
        );
        continue;
      }
      const isStyle = target.endsWith('.css');
      if (isStyle && !styleSet.has(target)) {
        report(
          file,
          'style-ownership',
          `"${specifier}" resolves to ${target}. A stylesheet may live only under: ${styleRoots.join(', ')}.`,
        );
        continue;
      }
      if (!isStyle && !fileSet.has(target)) {
        report(
          file,
          'unclassified',
          `"${specifier}" resolves to ${target}, which is not a checked source file. Checked files end in ${policy.extensions.join(', ')} and live under ${policy.sourceRoots.join(', ')}.`,
        );
        continue;
      }
      if (!isStyle) edges.add(target);

      const fromPkg = packageOwnerOf(file);
      const targetPkg = packageOwnerOf(target);
      const allowedPublic = targetPkg ? publicEntriesByPkg[targetPkg] : null;
      if (allowedPublic && fromPkg !== targetPkg && !allowedPublic.includes(target)) {
        report(
          file,
          'internal-access',
          `"${specifier}" reaches into private module ${target}; import public entry ${allowedPublic.join(' or ')} instead.`,
        );
        continue;
      }
      if (allowedPublic && fromPkg === targetPkg && allowedPublic.includes(target)) {
        report(
          file,
          'self-import',
          `${targetPkg} files must import sibling modules directly rather than re-importing public entry ${target}.`,
        );
        continue;
      }

      const targetLayer = layerOf(target, policy);
      if (typeof targetLayer !== 'string') continue;
      if (!layer.dependsOn.includes(targetLayer)) {
        report(file, 'layer', `${layerName} may not depend on ${targetLayer} ("${specifier}").`);
        continue;
      }

      const from = featureOf(file);
      const to = featureOf(target);
      if (from && to && from !== to) {
        report(
          file,
          'cross-feature',
          `Feature "${from}" may not import feature "${to}" ("${specifier}").`,
        );
      }

      if (targetPkg === 'packages/dom' && layer.domSymbols) {
        if (hasWildcardOrDefault) {
          report(
            file,
            'dom-symbol',
            `${layerName} may not use "${kind}" on packages/dom; named imports must be drawn from ${layer.domSymbols.join(', ')}.`,
          );
        }
        for (const symbol of names) {
          if (!layer.domSymbols.includes(symbol)) {
            report(
              file,
              'dom-symbol',
              `${layerName} may not import "${symbol}" from packages/dom. Allowed: ${layer.domSymbols.join(', ')}.`,
            );
          }
        }
      }
    }

    if (!layer.markup) {
      for (const mutation of new Set(facts.domMutations)) {
        report(
          file,
          'markup',
          `${layerName} may not mutate DOM markup or styles directly ("${mutation}"). Compose ui components instead.`,
        );
      }
    }

    if (facts.addsListener && !layer.listeners) {
      report(
        file,
        'listener',
        `${layerName} may not add a listener itself. Use \`scope.listen\`, or \`on\` when creating the element, so the listener ends with its owner.`,
      );
    }

    if (!layer.platform) {
      for (const name of new Set(facts.unboundIdentifiers)) {
        if (policy.platformGlobals.includes(name)) {
          report(
            file,
            'platform',
            `${layerName} may not use the platform global "${name}".${platformHint(name, layer)}`,
          );
        }
      }
    }
  }

  const cycle = findCycle(graph);
  if (cycle) report(cycle[0], 'cycle', `Dependency cycle: ${cycle.join(' -> ')}`);

  return violations.sort((a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule));
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const policy = JSON.parse(readFileSync(join(root, 'tool', 'architecture.json'), 'utf8'));
  const violations = checkArchitecture({ root, policy });
  if (violations.length === 0) {
    console.log('Architecture boundaries hold.');
  } else {
    for (const violation of violations)
      console.error(`${violation.file}: [${violation.rule}] ${violation.message}`);
    console.error(
      `\n${violations.length} boundary violation(s). Fix the code; do not add exemptions.`,
    );
    process.exit(1);
  }
}
