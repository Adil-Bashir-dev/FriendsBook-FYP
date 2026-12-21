'use strict';

const config = require('./config');

/** Thrown when a test cannot run. The runner reports it as [SKIP], never as [PASS]. */
class SkipTest extends Error {}

/** Filled by the login test and reused, so the suite logs in only once per run. */
const session = { accessToken: null, user: null };

/**
 * GET routes that also write to the database in this backend (they settle old
 * notifications, expire old friend requests, count views or fill a cache).
 */
const READS_THAT_WRITE = [
  /^\/notifications/,
  /^\/friends\/requests/,
  /^\/stories\/./,
  /^\/marketplace\/(ads|trending)/,
  /^\/auth\/google/,
];

/**
 * Keeps the suite read-only. A request that could change data is refused before it is sent.
 * Allowed: GET, login, refresh, and write methods WITHOUT a token, which only prove that the
 * backend answers 401.
 */
function assertSafeRequest(method, path, token) {
  if (method === 'GET') {
    const otherProfile = /^\/users\/([0-9a-f]{24})$/i.exec(path);
    const opensOtherProfile = otherProfile && otherProfile[1] !== session.user?.id;
    if (opensOtherProfile || READS_THAT_WRITE.some((rule) => rule.test(path))) {
      throw new Error(`Safety guard: GET ${path} can write to the database`);
    }
    return;
  }
  const isAuthCheck = method === 'POST' && ['/auth/login', '/auth/refresh'].includes(path);
  const isRejectionCheck = !token && !path.startsWith('/auth/');
  if (!isAuthCheck && !isRejectionCheck) {
    throw new Error(`Safety guard: ${method} ${path} is not read-only`);
  }
}

/**
 * Sends one HTTP request with Node's own fetch().
 * Returns { status, body, durationMs } for every HTTP answer, including 4xx and 5xx.
 * Throws only when there is no answer: the backend is off, or the time limit passed.
 */
async function request(method, path, { token, body, headers = {} } = {}) {
  assertSafeRequest(method, path, token);

  const startedAt = Date.now();
  let response;
  let text;
  try {
    response = await fetch(config.baseUrl + path, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    text = await response.text();
  } catch (error) {
    if (error.name === 'TimeoutError') {
      throw new Error(`No answer within ${config.timeoutMs} ms: ${method} ${path}`);
    }
    throw new Error(
      `Cannot reach ${config.baseUrl} (${error.cause?.code || error.message}). Is the backend running?`,
    );
  }

  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON: body stays null and the test's own assertions report it.
  }
  return { status: response.status, body: parsed, durationMs: Date.now() - startedAt };
}

const get = (path, token) => request('GET', path, { token });

function requireLogin() {
  if (!session.accessToken) throw new SkipTest('needs a successful login');
}

/** GET as the logged-in test account. Skips the test when the login did not work. */
async function getAsUser(path) {
  requireLogin();
  return get(path, session.accessToken);
}

function skip(reason) {
  throw new SkipTest(reason);
}

/** Loads data once and shares it between tests, so the same request is not repeated. */
function once(load) {
  let result;
  return () => (result ??= load());
}

module.exports = { SkipTest, session, request, get, getAsUser, requireLogin, skip, once };
