// Static HTTP server for serving native browser ES modules with zero build tools.
// Usage: node tool/serve.mjs
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDemoTaskApiHandler } from './demo_task_api.mjs';

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

export function startStaticServer(
  rootDir,
  { host = '127.0.0.1', port = 0, redirectRootTo = null, routes = {}, api = null } = {},
) {
  const absRoot = resolve(rootDir);
  const rootPrefix = absRoot.endsWith(sep) ? absRoot : absRoot + sep;
  return new Promise((resolvePromise, reject) => {
    const server = createServer((req, res) => {
      let reqPath;
      try {
        reqPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
      } catch {
        reqPath = '/';
      }
      if (api?.(req, res, reqPath)) return;
      if (Object.hasOwn(routes, reqPath)) {
        const { type = 'text/html; charset=utf-8', body = '' } = routes[reqPath];
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
        res.end(body);
        return;
      }
      if (redirectRootTo && reqPath === '/') {
        res.writeHead(302, { Location: redirectRootTo, 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      let rel = reqPath.endsWith('/') ? `${reqPath}index.html` : reqPath;
      let full = resolve(absRoot, rel.replace(/^\/+/, ''));
      if (existsSync(full) && statSync(full).isDirectory()) {
        full = join(full, 'index.html');
      }
      if (!full.startsWith(rootPrefix) || !existsSync(full) || !statSync(full).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const type = MIME_TYPES[extname(full)] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(readFileSync(full));
    });
    server.once('error', reject);
    server.listen(port, host, () => {
      resolvePromise({ server, url: `http://${host}:${server.address().port}` });
    });
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const repoRoot = resolve(fileURLToPath(import.meta.url), '..', '..');
  const port = Number(process.env.PORT ?? 4173);
  const { url } = await startStaticServer(repoRoot, {
    port,
    redirectRootTo: '/example/',
    api: createDemoTaskApiHandler(),
  });
  console.log(`Serving ${repoRoot} at ${url}/example/`);
}
