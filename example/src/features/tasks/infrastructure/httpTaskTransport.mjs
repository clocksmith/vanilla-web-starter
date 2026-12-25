import { AppFailure } from '../../../../../packages/core/src/index.mjs';
import { isCompletion, isTask } from '../domain/task.mjs';

function failureForStatus(status) {
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  if (status === 409 || status === 412) return 'conflict';
  if (status === 400 || status === 404 || status === 422) return 'validation';
  if (status === 408 || status === 429 || status >= 500) return 'unavailable';
  return 'unexpected';
}

/**
 * Task transport for a same-origin HTTP API. The production API must authorize every request
 * using its own session; an account ID selected in JavaScript is never authority.
 * Demo mode adds a synthetic-account header solely for the included loopback development API.
 */
export function createHttpTaskTransport({
  baseUrl = '/api/tasks',
  request = fetch,
  demo = false,
  timeoutMs = 15_000,
} = {}) {
  if (!baseUrl.startsWith('/') || baseUrl.startsWith('//') || /[?#\\\x00-\x20\x7f]/.test(baseUrl)) {
    throw new TypeError('Task API must use a same-origin absolute path');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new TypeError('Task request timeout must be a positive integer in milliseconds');
  }
  const base = baseUrl.replace(/\/$/, '');
  const send = async (identity, signal, path, options = {}, readSignal) => {
    const headers = { Accept: 'application/json', ...options.headers };
    if (demo) headers['X-Demo-Account'] = identity.accountId;
    if (signal?.aborted) throw new AppFailure('sessionExpired');
    if (readSignal?.aborted) throw new AppFailure('unavailable');
    const controller = new AbortController();
    let timer;
    let cancel;
    let cancelRead;
    // Race the entire request, including response decoding, because an injected transport
    // may ignore abort. The controller still cancels native fetch and body consumption.
    const interruption = new Promise((_, reject) => {
      const interrupt = (kind) => {
        reject(new AppFailure(kind));
        controller.abort();
      };
      cancel = () => interrupt('sessionExpired');
      signal?.addEventListener('abort', cancel, { once: true });
      cancelRead = () => interrupt('unavailable');
      readSignal?.addEventListener('abort', cancelRead, { once: true });
      timer = setTimeout(() => interrupt('unavailable'), timeoutMs);
    });
    const perform = async () => {
      let response;
      try {
        response = await request(base + path, {
          ...options,
          headers,
          signal: controller.signal,
          credentials: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
        });
      } catch (cause) {
        throw new AppFailure('unavailable', { cause });
      }
      if (controller.signal.aborted) throw new AppFailure('unavailable');
      if (!response.ok) throw new AppFailure(failureForStatus(response.status));
      try {
        return await response.json();
      } catch (cause) {
        throw new AppFailure('unexpected', { cause });
      }
    };
    try {
      return await Promise.race([interruption, perform()]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      readSignal?.removeEventListener('abort', cancelRead);
    }
  };
  const result = {
    forSession(session) {
      session.requireActive();
      const controller = new AbortController();
      session.registerCleanup(() => controller.abort());
      const call = (path, options, readSignal) => {
        session.requireActive();
        return send(session.key.identity, controller.signal, path, options, readSignal);
      };
      const checked = (value, id) => {
        if (!isTask(value) || value.id !== id) throw new AppFailure('unexpected');
        return value;
      };
      return {
        list: async (signal) => {
          const tasks = await call('', undefined, signal);
          if (
            !Array.isArray(tasks) ||
            !tasks.every(isTask) ||
            new Set(tasks.map((task) => task.id)).size !== tasks.length
          ) {
            throw new AppFailure('unexpected');
          }
          return tasks;
        },
        read: async (id, signal) => checked(await call('/' + encodeURIComponent(id), undefined, signal), id),
        complete: async (id, { note, etag, operationId, originalRevision }) => {
          const task = checked(
            await call('/' + encodeURIComponent(id) + '/complete', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'If-Match': etag,
                'Idempotency-Key': operationId,
              },
              body: JSON.stringify({ note }),
            }),
            id,
          );
          if (!isCompletion(task, id, { note, etag, originalRevision })) {
            throw new AppFailure('unexpected');
          }
          return task;
        },
      };
    },
  };
  if (demo) {
    result.simulateNextCompletion = (identity, behavior, signal) =>
      send(identity, signal, '/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ behavior }),
      });
  }
  return result;
}
