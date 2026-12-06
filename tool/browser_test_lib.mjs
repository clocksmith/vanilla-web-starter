// Zero-dependency browser test harness (suites, assertions, spies, fake timers, WAI-ARIA queries, and real DOM events).

// ---------------------------------------------------------------------------------------------
// Suite registry & lifecycle hooks

const suites = [];
const rootBeforeEach = [];
const rootAfterEach = [];
let currentSuite = null;

export function describe(name, fn) {
  const parent = currentSuite;
  const suite = { name, tests: [], beforeEach: [], afterEach: [], children: [], parent };
  if (parent) parent.children.push(suite);
  else suites.push(suite);
  currentSuite = suite;
  try {
    fn();
  } finally {
    currentSuite = parent;
  }
}

export function it(name, fn) {
  if (!currentSuite) {
    describe('default', () => it(name, fn));
    return;
  }
  currentSuite.tests.push({ name, fn });
}

export function beforeEach(fn) {
  if (currentSuite) currentSuite.beforeEach.push(fn);
  else rootBeforeEach.push(fn);
}

export function afterEach(fn) {
  if (currentSuite) currentSuite.afterEach.push(fn);
  else rootAfterEach.push(fn);
}

export function resetSuites() {
  suites.length = 0;
  rootBeforeEach.length = 0;
  rootAfterEach.length = 0;
  currentSuite = null;
}

async function runSuite(suite, prefix, inheritedBefore, inheritedAfter, results) {
  const fullPrefix = prefix ? `${prefix} > ${suite.name}` : suite.name;
  const befores = [...inheritedBefore, ...suite.beforeEach];
  const afters = [...suite.afterEach, ...inheritedAfter];

  for (const test of suite.tests) {
    results.total += 1;
    let passed = false;
    try {
      for (const hook of befores) await hook();
      await test.fn();
      passed = true;
    } catch (err) {
      results.failures.push({
        name: `${fullPrefix} > ${test.name}`,
        message: err instanceof Error ? err.stack || err.message : String(err),
      });
      } finally {
        for (const hook of afters) {
          try {
            await hook();
          } catch (hookErr) {
            if (passed) {
              results.failures.push({
                name: `${fullPrefix} > ${test.name} (afterEach)`,
                message: hookErr instanceof Error ? hookErr.stack || hookErr.message : String(hookErr),
              });
              passed = false;
            }
          }
        }
        restoreAllSpies();
        if (passed) results.passed += 1;
      }
  }

  for (const child of suite.children) {
    await runSuite(child, fullPrefix, befores, afters, results);
  }
}

export async function runRegisteredSuites() {
  const results = { total: 0, passed: 0, failures: [] };
  for (const suite of suites) {
    await runSuite(suite, '', [...rootBeforeEach], [...rootAfterEach], results);
  }
  resetSuites();
  return results;
}

// ---------------------------------------------------------------------------------------------
// Equality & assertions

const MATCHER_TAG = Symbol('matcher');

function isMatcher(v) {
  return Boolean(v && typeof v === 'object' && v[MATCHER_TAG]);
}

const isDomNode = (v) => typeof globalThis.Node === 'function' && v instanceof globalThis.Node;

function deepEqual(a, b, seen = new Map()) {
  if (isMatcher(b)) return b.match(a);
  if (isMatcher(a)) return a.match(b);
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  if (a.constructor !== b.constructor) {
    if (!(a instanceof RegExp && b instanceof RegExp) && !(a instanceof Date && b instanceof Date)) {
      if (Array.isArray(a) || Array.isArray(b)) return false;
    }
  }
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof RegExp && b instanceof RegExp) return a.source === b.source && a.flags === b.flags;
  if (seen.get(a) === b) return true;
  seen.set(a, b);
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx], seen));
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !deepEqual(v, b.get(k), seen)) return false;
    return true;
  }
  if (isDomNode(a) || isDomNode(b)) return a === b;
  const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k], seen));
}

function matchesSubset(actual, subset) {
  if (isMatcher(subset)) return subset.match(actual);
  if (Object.is(actual, subset)) return true;
  if (typeof subset !== 'object' || subset === null || typeof actual !== 'object' || actual === null) {
    return false;
  }
  if (Array.isArray(subset)) {
    return Array.isArray(actual) && subset.length === actual.length && subset.every((v, i) => matchesSubset(actual[i], v));
  }
  return Object.keys(subset).every((k) => Object.hasOwn(actual, k) && matchesSubset(actual[k], subset[k]));
}

function formatVal(v) {
  if (isDomNode(v)) return `<${v.nodeName.toLowerCase()}>`;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function matchesError(err, pattern) {
  if (typeof pattern === 'function') return err instanceof pattern;
  const msg = err instanceof Error ? err.message : String(err);
  return pattern instanceof RegExp ? pattern.test(msg) : msg.includes(String(pattern));
}

function makeAssertions(actual, negated = false) {
  const assert = (cond, msg) => {
    const ok = negated ? !cond : Boolean(cond);
    if (!ok) throw new Error(negated ? `Expected NOT: ${msg}` : msg);
  };

  return {
    get not() {
      return makeAssertions(actual, !negated);
    },
    get rejects() {
      const checkReject = (fn) => async (pattern) => {
        let threw = false;
        let caught;
        try {
          await actual;
        } catch (err) {
          threw = true;
          caught = err;
        }
        if (negated) {
          if (threw) throw new Error(`Expected promise not to reject, got: ${caught}`);
          return;
        }
        if (!threw) throw new Error('Expected promise to reject, but it resolved.');
        if (pattern !== undefined) fn(caught, pattern);
      };
      return {
        toThrow: checkReject((err, pattern) => {
          if (!matchesError(err, pattern)) {
            throw new Error(`Expected rejection matching ${pattern?.name ?? formatVal(pattern)}, got ${formatVal(err?.message ?? err)}`);
          }
        }),
        toBeInstanceOf: checkReject((err, ctor) => {
          if (!(err instanceof ctor)) {
            throw new Error(`Expected rejection to be instance of ${ctor?.name}, got ${formatVal(err)}`);
          }
        }),
        toMatchObject: checkReject((err, subset) => {
          if (!matchesSubset(err, subset)) {
            throw new Error(`Expected rejection to match object ${formatVal(subset)}, got ${formatVal(err)}`);
          }
        }),
      };
    },
    toBe(expected) {
      assert(Object.is(actual, expected), `Expected ${formatVal(actual)} to be ${formatVal(expected)}`);
    },
    toEqual(expected) {
      assert(deepEqual(actual, expected), `Expected ${formatVal(actual)} to equal ${formatVal(expected)}`);
    },
    toMatchObject(subset) {
      assert(matchesSubset(actual, subset), `Expected ${formatVal(actual)} to match object ${formatVal(subset)}`);
    },
    toContain(expected) {
      const has = typeof actual === 'string' ? actual.includes(expected) : Array.isArray(actual) && actual.includes(expected);
      assert(has, `Expected ${formatVal(actual)} to contain ${formatVal(expected)}`);
    },
    toMatch(pattern) {
      const str = String(actual);
      const ok = pattern instanceof RegExp ? pattern.test(str) : str.includes(String(pattern));
      assert(ok, `Expected ${formatVal(actual)} to match ${pattern}`);
    },
    toThrow(pattern) {
      let threw = false;
      let caught;
      try {
        actual();
      } catch (err) {
        threw = true;
        caught = err;
      }
      assert(threw, 'Expected function to throw');
      if (!negated && pattern !== undefined && !matchesError(caught, pattern)) {
        const label = typeof pattern === 'function' ? pattern.name : formatVal(pattern);
        const msg = caught instanceof Error ? caught.message : String(caught);
        throw new Error(`Expected error matching ${label}, got ${formatVal(msg)}`);
      }
    },
    toHaveLength(len) {
      assert(actual?.length === len, `Expected length ${actual?.length} to be ${len}`);
    },
    toHaveProperty(prop, value) {
      const has = actual != null && prop in Object(actual);
      if (arguments.length >= 2) {
        assert(has && deepEqual(actual[prop], value), `Expected ${prop}=${formatVal(actual?.[prop])} to be ${formatVal(value)}`);
      } else {
        assert(has, `Expected property ${prop} to exist`);
      }
    },
    toBeTruthy() {
      assert(Boolean(actual), `Expected ${formatVal(actual)} to be truthy`);
    },
    toBeFalsy() {
      assert(!actual, `Expected ${formatVal(actual)} to be falsy`);
    },
    toBeNull() {
      assert(actual === null, `Expected ${formatVal(actual)} to be null`);
    },
    toBeDefined() {
      assert(actual !== undefined, `Expected value to be defined`);
    },
    toBeUndefined() {
      assert(actual === undefined, `Expected ${formatVal(actual)} to be undefined`);
    },
    toBeGreaterThan(n) {
      assert(actual > n, `Expected ${actual} > ${n}`);
    },
    toBeGreaterThanOrEqual(n) {
      assert(actual >= n, `Expected ${actual} >= ${n}`);
    },
    toBeLessThan(n) {
      assert(actual < n, `Expected ${actual} < ${n}`);
    },
    toBeLessThanOrEqual(n) {
      assert(actual <= n, `Expected ${actual} <= ${n}`);
    },
    toBeInstanceOf(ctor) {
      assert(actual instanceof ctor, `Expected ${formatVal(actual)} to be instance of ${ctor?.name}`);
    },
    toHaveBeenCalled() {
      assert((actual?.mock?.calls?.length ?? 0) > 0, 'Expected spy to have been called');
    },
    toHaveBeenCalledTimes(count) {
      const actualCount = actual?.mock?.calls?.length ?? 0;
      assert(actualCount === count, `Expected spy to be called ${count} time(s), got ${actualCount}`);
    },
    toHaveBeenCalledWith(...args) {
      const calls = actual?.mock?.calls ?? [];
      assert(
        calls.some((call) => deepEqual(call, args)),
        `Expected spy to have been called with ${formatVal(args)}, calls: ${formatVal(calls)}`,
      );
    },
    toHaveBeenLastCalledWith(...args) {
      const calls = actual?.mock?.calls ?? [];
      const last = calls[calls.length - 1];
      assert(
        calls.length > 0 && deepEqual(last, args),
        `Expected last call to be ${formatVal(args)}, got ${formatVal(last)}`,
      );
    },
  };
}

export function expect(actual) {
  return makeAssertions(actual, false);
}

expect.stringMatching = (pattern) => ({
  [MATCHER_TAG]: true,
  match(val) {
    if (typeof val !== 'string') return false;
    return pattern instanceof RegExp ? pattern.test(val) : val.includes(String(pattern));
  },
});

expect.anything = () => ({
  [MATCHER_TAG]: true,
  match(val) {
    return val !== null && val !== undefined;
  },
});

// ---------------------------------------------------------------------------------------------
// Spies & fake timers

const activeSpies = [];
const realTimers = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  setInterval: globalThis.setInterval.bind(globalThis),
  clearInterval: globalThis.clearInterval.bind(globalThis),
  requestAnimationFrame: globalThis.requestAnimationFrame?.bind(globalThis),
  cancelAnimationFrame: globalThis.cancelAnimationFrame?.bind(globalThis),
};
let fakeState = null;

function restoreTimersIfFake() {
  if (!fakeState) return;
  globalThis.setTimeout = realTimers.setTimeout;
  globalThis.clearTimeout = realTimers.clearTimeout;
  globalThis.setInterval = realTimers.setInterval;
  globalThis.clearInterval = realTimers.clearInterval;
  if (realTimers.requestAnimationFrame) globalThis.requestAnimationFrame = realTimers.requestAnimationFrame;
  if (realTimers.cancelAnimationFrame) globalThis.cancelAnimationFrame = realTimers.cancelAnimationFrame;
  fakeState = null;
}

export const vi = {
  fn(impl) {
    let customImpl = impl;
    const calls = [];
    const fn = function (...args) {
      calls.push(args);
      return customImpl ? customImpl.apply(this, args) : undefined;
    };
    fn.mock = { calls };
    fn.mockImplementation = (next) => {
      customImpl = next;
      return fn;
    };
    fn.mockClear = () => {
      calls.length = 0;
      return fn;
    };
    fn.mockRestore = () => {
      customImpl = impl;
      calls.length = 0;
    };
    activeSpies.push(fn);
    return fn;
  },
  spyOn(target, key) {
    const hadOwn = Object.hasOwn(target, key);
    const orig = target[key];
    let impl = orig;
    const calls = [];
    const wrapper = function (...args) {
      calls.push(args);
      return impl ? impl.apply(this, args) : undefined;
    };
    wrapper.mock = { calls };
    wrapper.mockImplementation = (next) => {
      impl = next;
      return wrapper;
    };
    wrapper.mockRestore = () => {
      if (hadOwn) target[key] = orig;
      else delete target[key];
    };
    target[key] = wrapper;
    activeSpies.push(wrapper);
    return wrapper;
  },
  useFakeTimers() {
    if (fakeState) return;
    let nextId = 1;
    const tasks = new Map();
    let now = 0;
    fakeState = {
      get now() {
        return now;
      },
      advance(ms) {
        const target = now + ms;
        for (;;) {
          let soonest = null;
          for (const task of tasks.values()) {
            if (task.at <= target && (!soonest || task.at < soonest.at)) soonest = task;
          }
          if (!soonest) break;
          now = soonest.at;
          if (soonest.interval !== undefined) soonest.at += soonest.interval;
          else tasks.delete(soonest.id);
          soonest.fn(...soonest.args);
        }
        now = target;
      },
    };
    globalThis.setTimeout = (fn, ms = 0, ...args) => {
      const id = nextId++;
      tasks.set(id, { id, at: now + Math.max(0, Number(ms) || 0), fn, args });
      return id;
    };
    globalThis.clearTimeout = (id) => {
      tasks.delete(id);
    };
    globalThis.setInterval = (fn, ms = 0, ...args) => {
      const id = nextId++;
      const interval = Math.max(1, Number(ms) || 1);
      tasks.set(id, { id, at: now + interval, interval, fn, args });
      return id;
    };
    globalThis.clearInterval = (id) => {
      tasks.delete(id);
    };
    if (realTimers.requestAnimationFrame) {
      globalThis.requestAnimationFrame = (cb) => {
        const id = nextId++;
        tasks.set(id, { id, at: now + 16, fn: () => cb(now), args: [] });
        return id;
      };
      globalThis.cancelAnimationFrame = (id) => {
        tasks.delete(id);
      };
    }
  },
  advanceTimersByTime(ms) {
    if (!fakeState) throw new Error('advanceTimersByTime called without useFakeTimers()');
    fakeState.advance(ms);
  },
  useRealTimers() {
    restoreTimersIfFake();
  },
};

export function restoreAllSpies() {
  while (activeSpies.length > 0) activeSpies.pop().mockRestore?.();
  restoreTimersIfFake();
}

// ---------------------------------------------------------------------------------------------
// WAI-ARIA queries & DOM events (browser runtime)

const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

const INPUT_ROLES = {
  button: 'button',
  submit: 'button',
  reset: 'button',
  image: 'button',
  checkbox: 'checkbox',
  radio: 'radio',
  range: 'slider',
  number: 'spinbutton',
  search: 'searchbox',
};

const TAG_ROLES = {
  button: 'button',
  summary: 'button',
  textarea: 'textbox',
  option: 'option',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  ul: 'list',
  ol: 'list',
  li: 'listitem',
  nav: 'navigation',
  main: 'main',
  header: 'banner',
  footer: 'contentinfo',
  aside: 'complementary',
  form: 'form',
  section: 'region',
  article: 'article',
  dialog: 'dialog',
  table: 'table',
  tr: 'row',
  td: 'cell',
  th: 'columnheader',
  progress: 'progressbar',
  output: 'status',
  fieldset: 'group',
  hr: 'separator',
  p: 'paragraph',
};

function matchesRole(el, targetRole) {
  const explicit = norm(el.getAttribute?.('role')).split(' ')[0];
  if (explicit) return explicit === targetRole;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'a' || tag === 'area') return el.hasAttribute('href') && targetRole === 'link';
  if (tag === 'img') return targetRole === (el.getAttribute('alt') === '' ? 'presentation' : 'img');
  if (tag === 'select') return targetRole === (el.multiple || el.size > 1 ? 'listbox' : 'combobox');
  if (tag === 'input') {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    if (type === 'hidden') return false;
    if (INPUT_ROLES[type]) {
      if (targetRole === 'textbox' && type === 'search') return true;
      return INPUT_ROLES[type] === targetRole;
    }
    return targetRole === (el.hasAttribute('list') ? 'combobox' : 'textbox');
  }
  if (tag === 'div' || tag === 'section' || tag === 'aside' || tag === 'header' || tag === 'footer') {
    if (targetRole === 'region' && tag === 'section') return accessibleName(el).length > 0;
  }
  return TAG_ROLES[tag] === targetRole;
}

function accessibleName(el) {
  const labelledBy = norm(el.getAttribute('aria-labelledby'));
  if (labelledBy) {
    const text = labelledBy
      .split(' ')
      .map((id) => norm(el.ownerDocument.getElementById(id)?.textContent))
      .filter(Boolean)
      .join(' ');
    if (text) return text;
  }
  const ariaLabel = norm(el.getAttribute('aria-label'));
  if (ariaLabel) return ariaLabel;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') {
    const labels = [...(el.labels ?? [])].map((label) => norm(label.textContent)).filter(Boolean);
    if (labels.length > 0) return labels.join(' ');
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    if (['button', 'submit', 'reset'].includes(type) && el.value) return norm(el.value);
    return norm(el.getAttribute('alt') ?? el.getAttribute('placeholder') ?? el.getAttribute('title'));
  }
  if (tag === 'img') return norm(el.getAttribute('alt') ?? el.getAttribute('title'));
  if (tag === 'fieldset') {
    const legend = norm(el.querySelector('legend')?.textContent);
    if (legend) return legend;
  }
  return norm(el.textContent) || norm(el.getAttribute('title'));
}

function isHiddenFromQueries(el) {
  let cur = el;
  while (cur && cur.nodeType === 1) {
    if (cur.hidden || cur.getAttribute('aria-hidden') === 'true') return true;
    cur = cur.parentElement;
  }
  return false;
}

function matchNameOption(value, expected) {
  if (expected === undefined) return true;
  if (expected instanceof RegExp) return expected.test(value);
  return value === norm(String(expected));
}

export function within(rootEl) {
  const queryAllByRole = (role, opts = {}) => {
    const nodes = [...rootEl.querySelectorAll('*')];
    if (rootEl !== document.body && rootEl !== document.documentElement) nodes.unshift(rootEl);
    return nodes.filter((el) => {
      if (isHiddenFromQueries(el)) return false;
      if (!matchesRole(el, role)) return false;
      if (opts.name !== undefined && !matchNameOption(accessibleName(el), opts.name)) return false;
      if (opts.pressed !== undefined && (el.getAttribute('aria-pressed') === 'true') !== opts.pressed) return false;
      if (opts.selected !== undefined && (el.getAttribute('aria-selected') === 'true') !== opts.selected) return false;
      if (opts.current !== undefined && (el.getAttribute('aria-current') === String(opts.current) || (opts.current === true && el.hasAttribute('aria-current'))) !== Boolean(opts.current)) {
        return false;
      }
      return true;
    });
  };

  const queryAllByText = (matcher) => {
    const match = (text) =>
      matcher instanceof RegExp ? matcher.test(text) : text === norm(String(matcher));
    return [...rootEl.querySelectorAll('*')].filter((el) => {
      if (isHiddenFromQueries(el)) return false;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return false;
      const ownText = norm([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''));
      if (ownText && match(ownText)) return true;
      return el.children.length === 0 && match(norm(el.textContent));
    });
  };

  const single = (matches, desc) => {
    if (matches.length === 0) {
      throw new Error(`Unable to find element: ${desc}\nBody text: ${norm(rootEl.textContent).slice(0, 600)}`);
    }
    if (matches.length > 1) {
      throw new Error(`Found ${matches.length} elements matching: ${desc}`);
    }
    return matches[0];
  };

  return {
    queryAllByRole,
    queryByRole: (role, opts) => {
      const m = queryAllByRole(role, opts);
      if (m.length > 1) throw new Error(`Found multiple elements with role ${role}`);
      return m[0] ?? null;
    },
    getByRole: (role, opts) => single(queryAllByRole(role, opts), `role=${role} ${opts ? JSON.stringify(opts) : ''}`),
    getAllByRole: (role, opts) => {
      const m = queryAllByRole(role, opts);
      if (m.length === 0) throw new Error(`Unable to find any elements with role ${role}`);
      return m;
    },
    queryByText: (text) => queryAllByText(text)[0] ?? null,
    getByText: (text) => single(queryAllByText(text), `text=${String(text)}`),
    getAllByText: (text) => {
      const m = queryAllByText(text);
      if (m.length === 0) throw new Error(`Unable to find text ${String(text)}`);
      return m;
    },
    findByRole: (role, opts) => waitFor(() => single(queryAllByRole(role, opts), `role=${role} ${opts ? JSON.stringify(opts) : ''}`)),
    findByText: (text) => waitFor(() => single(queryAllByText(text), `text=${String(text)}`)),
    getByLabelText: (label) => {
      const matches = [...rootEl.querySelectorAll('input, select, textarea')].filter(
        (el) => !isHiddenFromQueries(el) && matchNameOption(accessibleName(el), label),
      );
      return single(matches, `label=${String(label)}`);
    },
  };
}

export const screen = new Proxy(
  {},
  {
    get(_, prop) {
      return within(document.body)[prop];
    },
  },
);

export async function waitFor(fn, { timeout = 2000, interval = 15 } = {}) {
  const deadline = Date.now() + timeout;
  let lastError = null;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
    }
    if (Date.now() >= deadline) throw lastError ?? new Error('waitFor timed out');
    await new Promise((r) => realTimers.setTimeout(r, interval));
  }
}

export const fireEvent = {
  keyDown(target, init = {}) {
    return target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  },
  keyUp(target, init = {}) {
    return target.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init }));
  },
  compositionStart(target, init = {}) {
    return target.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, ...init }));
  },
  compositionEnd(target, init = {}) {
    return target.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, ...init }));
  },
};

function parseKeyTokens(spec) {
  const tokens = [];
  const mods = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };
  const mapMod = (name) => {
    const low = name.toLowerCase();
    if (low === 'control') return 'ctrlKey';
    if (low === 'meta') return 'metaKey';
    if (low === 'shift') return 'shiftKey';
    if (low === 'alt') return 'altKey';
    return null;
  };
  let i = 0;
  while (i < spec.length) {
    if (spec[i] === '{') {
      const end = spec.indexOf('}', i + 1);
      if (end !== -1) {
        const inner = spec.slice(i + 1, end);
        i = end + 1;
        if (inner.endsWith('>')) {
          const prop = mapMod(inner.slice(0, -1));
          if (prop) {
            mods[prop] = true;
            continue;
          }
        }
        if (inner.startsWith('/')) {
          const prop = mapMod(inner.slice(1));
          if (prop) {
            mods[prop] = false;
            continue;
          }
        }
        tokens.push({ key: inner, mods: { ...mods } });
        continue;
      }
    }
    tokens.push({ key: spec[i], mods: { ...mods } });
    i += 1;
  }
  return tokens;
}

function tabCandidates() {
  return [...document.body.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]')].filter(
    (el) => !isHiddenFromQueries(el) && el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]'),
  );
}

async function dispatchKeyboard(spec) {
  for (const { key, mods } of parseKeyTokens(spec)) {
    const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
    const init = {
      key,
      code: key === ' ' ? 'Space' : key.length === 1 && /[a-zA-Z]/.test(key) ? `Key${key.toUpperCase()}` : key,
      bubbles: true,
      cancelable: true,
      ...mods,
    };
    const notCancelled = target.dispatchEvent(new KeyboardEvent('keydown', init));
    if (notCancelled) {
      if ((key === 'Enter' || key === ' ') && target instanceof HTMLButtonElement && !target.disabled) {
        target.click();
      } else if (key === 'Tab') {
        await userEvent.tab({ shift: mods.shiftKey });
      } else if (
        (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
        !target.disabled &&
        !target.readOnly &&
        !mods.ctrlKey &&
        !mods.metaKey
      ) {
        if (key === 'Backspace') {
          const start = target.selectionStart ?? target.value.length;
          const end = target.selectionEnd ?? target.value.length;
          if (start !== end) {
            target.value = target.value.slice(0, start) + target.value.slice(end);
            target.setSelectionRange(start, start);
          } else if (start > 0) {
            target.value = target.value.slice(0, start - 1) + target.value.slice(start);
            target.setSelectionRange(start - 1, start - 1);
          }
          target.dispatchEvent(new Event('input', { bubbles: true }));
        } else if (key.length === 1) {
          const start = target.selectionStart ?? target.value.length;
          const end = target.selectionEnd ?? target.value.length;
          target.value = target.value.slice(0, start) + key + target.value.slice(end);
          target.setSelectionRange(start + 1, start + 1);
          target.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    }
    target.dispatchEvent(new KeyboardEvent('keyup', init));
  }
}

export const userEvent = {
  setup() {
    return userEvent;
  },
  async click(el) {
    if (el.tabIndex >= 0 && !el.matches(':disabled')) el.focus();
    el.click();
  },
  async clear(el) {
    el.focus();
    el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  },
  async type(el, text) {
    if (document.activeElement !== el) el.focus();
    await dispatchKeyboard(text);
  },
  async keyboard(spec) {
    await dispatchKeyboard(spec);
  },
  async tab({ shift = false } = {}) {
    const stops = tabCandidates();
    if (stops.length === 0) return;
    const idx = stops.indexOf(document.activeElement);
    if (idx === -1) {
      (shift ? stops.at(-1) : stops[0]).focus();
      return;
    }
    const nextIdx = idx + (shift ? -1 : 1);
    if (nextIdx < 0 || nextIdx >= stops.length) {
      document.activeElement?.blur?.();
      return;
    }
    stops[nextIdx].focus();
  },
};
