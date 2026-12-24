// Loopback-only example API, serving synthetic A/B/guest accounts (not authentication).
import { AppFailure, failureKindOf } from '../packages/core/src/index.mjs';
import { MemoryTaskServer } from '../example/src/features/tasks/infrastructure/memoryTaskServer.mjs';

const prefix = '/demo-api/tasks';
function reply(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(value));
}
const failureStatus = {
  validation: 422,
  conflict: 409,
  forbidden: 403,
  unauthenticated: 401,
  sessionExpired: 401,
  unavailable: 503,
  unexpected: 500,
};

async function parseBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json'))
    throw new AppFailure('validation');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new AppFailure('validation');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (cause) {
    throw new AppFailure('validation', { cause });
  }
}

export function createDemoTaskApiHandler({ server = new MemoryTaskServer() } = {}) {
  return (req, res, pathname) => {
    if (pathname !== prefix && !pathname.startsWith(prefix + '/')) return false;
    void (async () => {
      try {
        // Refuse cross-origin browser requests and non-loopback DNS-rebinding host names.
        if (
          !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '') ||
          (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
        ) {
          throw new AppFailure('forbidden');
        }
        const accountId = req.headers['x-demo-account'];
        if (!['A', 'B', 'guest'].includes(accountId)) throw new AppFailure('unauthenticated');
        const identity = { accountId };
        const api = server.forAccount(identity);
        const suffix = pathname.slice(prefix.length);
        if (req.method === 'GET' && suffix === '') return reply(res, 200, await api.list());
        if (req.method === 'GET' && /^\/[^/]+$/.test(suffix)) {
          return reply(res, 200, await api.read(suffix.slice(1)));
        }
        if (req.method === 'POST' && suffix === '/simulate') {
          const { behavior } = await parseBody(req);
          if (!['reject', 'loseResponse'].includes(behavior)) throw new AppFailure('validation');
          server.simulateNextCompletion(identity, behavior);
          return reply(res, 200, { armed: true });
        }
        const complete = /^\/([^/]+)\/complete$/.exec(suffix);
        if (req.method === 'POST' && complete) {
          const { note } = await parseBody(req);
          const etag = req.headers['if-match'];
          const operationId = req.headers['idempotency-key'];
          if (
            typeof note !== 'string' ||
            typeof etag !== 'string' ||
            typeof operationId !== 'string' ||
            operationId.length === 0 ||
            operationId.length > 256
          ) {
            throw new AppFailure('validation');
          }
          return reply(res, 200, await api.complete(complete[1], { note, etag, operationId }));
        }
        return reply(res, 404, { kind: 'validation' });
      } catch (error) {
        const kind = failureKindOf(error);
        if (!res.writableEnded) reply(res, failureStatus[kind] ?? 500, { kind });
      }
    })();
    return true;
  };
}
