// Runs every DOM, UI, example, and page-helper test suite inside real headless Chromium.
// No jsdom, vitest, or @testing-library dependencies required.
import { readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserOrSkip, launchBrowser, startStaticServer } from './smoke_browser.mjs';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
const TEST_MODULES = [
  'packages/dom/test/dom.test.mjs',
  'packages/dom/test/binding.test.mjs',
  'packages/ui/test/ui.test.mjs',
  'packages/ui/test/controls.test.mjs',
  'packages/ui/test/grid.test.mjs',
  'example/test/sessionGate.test.mjs',
  'example/test/composition.test.mjs',
  'example/test/journey.test.mjs',
  'tool/test/smoke_browser_page.test.mjs',
];

function discoverMissingBrowserTests() {
  const dirs = ['packages/dom/test', 'packages/ui/test', 'example/test', 'tool/test'];
  const actual = new Set();
  for (const dir of dirs) {
    for (const name of readdirSync(join(REPO_ROOT, dir))) {
      if (name.endsWith('.test.mjs')) {
        const rel = join(dir, name).split(sep).join('/');
        if (rel === 'example/test/taskRepository.test.mjs' || rel.startsWith('tool/test/') && rel !== 'tool/test/smoke_browser_page.test.mjs') {
          continue;
        }
        actual.add(rel);
      }
    }
  }
  for (const rel of actual) {
    if (!TEST_MODULES.includes(rel)) {
      throw new Error(`Browser test "${rel}" is not listed in tool/test_browser.mjs.`);
    }
  }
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
  discoverMissingBrowserTests();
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
    for (const rel of TEST_MODULES) {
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
  console.log(`Browser tests passed: ${TEST_MODULES.length} files, ${passed}/${total} tests.`);
}

main().catch((err) => {
  console.error(`Browser tests FAILED: ${err.message}`);
  process.exit(1);
});
