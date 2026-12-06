import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, describe, it } from 'node:test';
import { dirname, join } from 'node:path';
import { expect, vi } from '../browser_test_lib.mjs';
import {
  browserOrSkip,
  findBrowser,
  loadAppSmoke,
  parseKey,
} from '../smoke_browser.mjs';

const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function folder(files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vws-smoke-')));
  roots.push(root);
  for (const [p, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), content);
    chmodSync(join(root, p), 0o755);
  }
  return root;
}

const macCache = 'Library/Caches/ms-playwright';
const fullChromium = `${macCache}/chromium-1200/chrome-mac/Chromium.app/Contents/MacOS/Chromium`;
const oldShell = `${macCache}/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const newShell = `${macCache}/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const linuxChromium = '.cache/ms-playwright/chromium-1300/chrome-linux/chrome';

describe('findBrowser', () => {
  const nowhere = { env: { PATH: '' }, installed: [] };

  it('returns null when there is no browser anywhere', async () => {
    expect(await findBrowser({ ...nowhere, home: folder() })).toBeNull();
  });

  it('uses the Playwright cache before CHROME_BIN: full Chromium first, then the newest shell', async () => {
    const both = folder({ [fullChromium]: '', [oldShell]: '', [newShell]: '', 'bin/chrome': '' });
    const env = { PATH: '', CHROME_BIN: join(both, 'bin/chrome') };
    expect((await findBrowser({ ...nowhere, env, home: both })).path).toBe(
      join(both, fullChromium),
    );
    const shells = folder({ [oldShell]: '', [newShell]: '' });
    expect((await findBrowser({ ...nowhere, home: shells })).path).toBe(join(shells, newShell));
    const linux = folder({ [linuxChromium]: '' });
    expect((await findBrowser({ ...nowhere, home: linux })).path).toBe(join(linux, linuxChromium));
    const custom = folder({ 'browsers/chromium-9/chrome-linux/chrome': '' });
    expect(
      (
        await findBrowser({
          ...nowhere,
          env: { PATH: '', PLAYWRIGHT_BROWSERS_PATH: join(custom, 'browsers') },
          home: both,
        })
      ).path,
    ).toBe(join(custom, 'browsers/chromium-9/chrome-linux/chrome'));
  });

  it('falls back to CHROME_BIN, then installed browsers, then PATH', async () => {
    const home = folder({ 'bin/chrome': '', 'apps/Chrome': '', 'path/chromium': '' });
    const installed = [join(home, 'apps/Missing'), join(home, 'apps/Chrome')];
    const pathEnv = { PATH: join(home, 'path') };
    expect(
      await findBrowser({
        ...nowhere,
        env: { ...pathEnv, CHROME_BIN: join(home, 'bin/chrome') },
        home,
        installed,
      }),
    ).toEqual({ path: join(home, 'bin/chrome'), source: 'CHROME_BIN' });
    expect(
      await findBrowser({ ...nowhere, env: { ...pathEnv, CHROME_BIN: '/no/such' }, home, installed }),
    ).toEqual({ path: join(home, 'apps/Chrome'), source: 'installed browser' });
    expect(await findBrowser({ ...nowhere, env: pathEnv, home })).toEqual({
      path: join(home, 'path/chromium'),
      source: 'installed browser on PATH',
    });
  });
});

describe('browserOrSkip', () => {
  const none = async () => null;

  it('returns the browser when there is one', async () => {
    const browser = { path: '/b', source: 'CHROME_BIN' };
    expect(
      await browserOrSkip('Browser smoke', { CHROME_REQUIRED: '1' }, async () => browser),
    ).toBe(browser);
  });

  it('skips with one SKIPPED line when no browser is found', async () => {
    for (const env of [
      {},
      { SMOKE_OPTIONAL: '1' },
      { SMOKE_OPTIONAL: '1', CHROME_REQUIRED: '1' },
    ]) {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      expect(await browserOrSkip('Browser smoke', env, none)).toBeNull();
      expect(log.mock.calls.map(([line]) => line)).toEqual([
        expect.stringMatching(/^SKIPPED: Browser smoke did not run because no Chromium or Chrome/),
      ]);
      log.mockRestore();
    }
  });

  it('fails when CHROME_REQUIRED=1 and the skip was not allowed', async () => {
    await expect(browserOrSkip('Browser smoke', { CHROME_REQUIRED: '1' }, none)).rejects.toThrow(
      /Browser smoke cannot run: no Chromium or Chrome was found/,
    );
    await expect(
      browserOrSkip('Browser smoke', { CHROME_REQUIRED: '1', SMOKE_OPTIONAL: '0' }, none),
    ).rejects.toThrow(/CHROME_REQUIRED=1/);
  });
});

describe('loadAppSmoke', () => {
  it('returns null without a file, the exported function with one, and rejects other exports', async () => {
    const root = join(
      folder({
        'steps/default.mjs': `export default async function steps() { return 'default'; }\n`,
        'steps/named.mjs': `export const smoke = async () => 'named';\n`,
        'steps/wrong.mjs': `export const steps = 1;\n`,
      }),
      'steps',
    );
    expect(await loadAppSmoke(join(root, 'missing.mjs'))).toBeNull();
    expect(await (await loadAppSmoke(join(root, 'default.mjs')))()).toBe('default');
    expect(await (await loadAppSmoke(join(root, 'named.mjs')))()).toBe('named');
    await expect(loadAppSmoke(join(root, 'wrong.mjs'))).rejects.toThrow(
      /must export an async function/,
    );
  });
});

describe('parseKey', () => {
  it('reads named keys, characters and modifiers', () => {
    expect(parseKey('Tab')).toEqual({ key: 'Tab', code: 'Tab', keyCode: 9, modifiers: 0 });
    expect(parseKey('Shift+Tab')).toMatchObject({ key: 'Tab', keyCode: 9, modifiers: 8 });
    expect(parseKey('Enter')).toMatchObject({ key: 'Enter', keyCode: 13, text: '\r' });
    expect(parseKey('Space')).toMatchObject({ key: ' ', code: 'Space', keyCode: 32, text: ' ' });
    expect(parseKey('a')).toMatchObject({ key: 'a', code: 'KeyA', keyCode: 65, text: 'a' });
    expect(parseKey('Shift+a')).toMatchObject({ key: 'A', text: 'A', modifiers: 8 });
    expect(parseKey('7')).toMatchObject({ key: '7', code: 'Digit7', keyCode: 55, text: '7' });
    expect(parseKey('+')).toMatchObject({ key: '+', text: '+', modifiers: 0 });
    expect(parseKey('Control+a')).toMatchObject({ key: 'a', modifiers: 2 });
    expect(parseKey('Control+a').text).toBeUndefined();
    expect(parseKey('Control+Shift+Meta+Alt+ArrowDown')).toMatchObject({
      keyCode: 40,
      modifiers: 15,
    });
  });

  it('rejects keys and modifiers it does not know, naming the choices', () => {
    expect(() => parseKey('Return')).toThrow(/Unknown key "Return".*Enter/);
    expect(() => parseKey('Ctrl+a')).toThrow(/Unknown modifier "Ctrl".*Control/);
  });
});
