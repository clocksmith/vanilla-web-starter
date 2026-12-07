// Runs every DOM, UI, example, and page-helper test suite inside real headless Chromium.
// No jsdom, vitest, or @testing-library dependencies required.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserOrSkip, launchBrowser, startStaticServer } from './smoke_browser.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const TEST_DIRS = ['packages/dom/test', 'packages/ui/test', 'example/test', 'tool/test'];
const NODE_TEST_IMPORT = /\bfrom\s+['"]node:test['"]/;

function discoverBrowserTests() {
  const files = [];
  for (const dir of TEST_DIRS) {
    const absDir = join(REPO_ROOT, dir);
    if (!existsSync(absDir)) continue;
    for (const name of readdirSync(absDir).sort()) {
      if (!name.endsWith('.test.mjs')) continue;
      const absPath = join(absDir, name);
      if (!NODE_TEST_IMPORT.test(readFileSync(absPath, 'utf8'))) {
        files.push(join(dir, name).split(sep).join('/'));
      }
    }
  }
  return files;
}

async function runFileInTab(cdp, baseUrl, relPath) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params = {}) => cdp.send(method, params, sessionId);
  const pageErrors = [];
  const off = cdp.onEvent((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params?.exceptionDetails ?? {};
      pageErrors.push(d.exception?.description ?? d.text ?? 'Uncaught exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const text = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? a.type).join(' ');
      pageErrors.push(`Console error: ${text}`);
    }
  });

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });

    await send('Page.navigate', { url: `${baseUrl}/__test_host__.html` });
    for (let i = 0; i < 200; i += 1) {
      const ready = await send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
      if (ready.result?.value === 'complete') break;
      await new Promise((r) => setTimeout(r, 15));
    }

    const res = await send('Runtime.evaluate', {
      expression: `(async () => {
        const lib = await import('/tool/browser_test_lib.mjs');
        lib.resetSuites();
        await import('/${relPath}');
        const result = await lib.runRegisteredSuites();
        lib.restoreAllSpies();
        return result;
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'Evaluation error');
    }
    const result = res.result?.value;
    if (!result) throw new Error(`No test result returned for ${relPath}`);
    if (pageErrors.length > 0 && result.failures.length === 0) {
      result.failures.push({ name: `${relPath} runtime errors`, message: pageErrors.join('\n') });
    }
    return result;
  } finally {
    off();
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

async function main() {
  const testModules = discoverBrowserTests();
  if (testModules.length === 0) throw new Error('No browser test files found.');
  const browser = await browserOrSkip('Browser unit tests');
  if (!browser) return;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>Browser Tests</title><link rel="stylesheet" href="/packages/ui/styles.css" /></head><body></body></html>`;
  const { server, url } = await startStaticServer(REPO_ROOT, {
    routes: { '/__test_host__.html': { type: 'text/html; charset=utf-8', body: html } },
  });
  const { cdp, close } = await launchBrowser(browser.path);

  let total = 0;
  let passed = 0;
  const failures = [];
  try {
    for (const rel of testModules) {
      const res = await runFileInTab(cdp, url, rel);
      total += res.total;
      passed += res.passed;
      if (res.failures.length > 0) {
        console.log(`  FAIL ${rel} (${res.passed}/${res.total})`);
        for (const f of res.failures) failures.push(`${rel} :: ${f.name}\n${f.message}`);
      } else {
        console.log(`  ok   ${rel} (${res.passed}/${res.total})`);
      }
    }
  } finally {
    await close();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }

  if (failures.length > 0) {
    for (const msg of failures) console.error(`\n${msg}`);
    throw new Error(`${failures.length} browser test(s) failed out of ${total}.`);
  }
  console.log(`Browser tests passed: ${testModules.length} files, ${passed}/${total} tests.`);
}

main().catch((err) => {
  console.error(`Browser tests FAILED: ${err.message}`);
  process.exit(1);
});
