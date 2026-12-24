import { AppFailure } from '../../../../../packages/core/src/index.mjs';
import { isTask } from '../domain/task.mjs';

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
} = {}) {
  if (!baseUrl.startsWith('/') || baseUrl.startsWith('//') || /[?#\\\x00-\x20\x7f]/.test(baseUrl)) {
    throw new TypeError('Task API must use a same-origin absolute path');
  }
  const base = baseUrl.replace(/\/$/, '');
  const send = async (identity, signal, path, options = {}) => {
    const headers = { Accept: 'application/json', ...options.headers };
    if (demo) headers['X-Demo-Account'] = identity.accountId;
    let response;
    try {
      response = await request(base + path, {
        ...options,
        headers,
        signal,
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
      });
    } catch (cause) {
      throw new AppFailure('unavailable', { cause });
    }
    if (!response.ok) throw new AppFailure(failureForStatus(response.status));
    try {
      return await response.json();
    } catch (cause) {
      throw new AppFailure('unexpected', { cause });
    }
  };
  const result = {
    forSession(session) {
      session.requireActive();
      const controller = new AbortController();
      session.registerCleanup(() => controller.abort());
      const call = (path, options) => {
        session.requireActive();
        return send(session.key.identity, controller.signal, path, options);
      };
      const checked = (value, id) => {
        if (!isTask(value) || value.id !== id) throw new AppFailure('unexpected');
        return value;
      };
      return {
        list: async () => {
          const tasks = await call('');
          if (
            !Array.isArray(tasks) ||
            !tasks.every(isTask) ||
            new Set(tasks.map((task) => task.id)).size !== tasks.length
          ) {
            throw new AppFailure('unexpected');
          }
          return tasks;
        },
        read: async (id) => checked(await call('/' + encodeURIComponent(id)), id),
        complete: async (id, { note, etag, operationId }) => {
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
          if (!task.completed || task.note !== note) throw new AppFailure('unexpected');
          return task;
        },
      };
    },
  };
  if (demo) {
    result.simulateNextCompletion = (identity, behavior) =>
      send(identity, undefined, '/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ behavior }),
      });
  }
  return result;
}
