'use strict';

const config = require('./config');
const { request, get, session, requireLogin } = require('./helpers');
const {
  assertEqual,
  assertTrue,
  assertStatus,
  assertContains,
  assertExists,
  assertFields,
} = require('./assertions');

/** Nobody can own this address: .invalid is reserved and can never be registered. */
const UNKNOWN_EMAIL = 'no-such-user@friendsbook-tests.invalid';

module.exports = {
  name: 'Authentication',
  tests: [
    {
      name: 'Backend health check',
      async run() {
        const res = await get('/health');
        assertStatus(res, 200);
        assertEqual(res.body.status, 'ok', 'status');
        assertEqual(res.body.service, 'FriendsBook API', 'service');
        assertEqual(res.body.database.connected, true, 'database.connected');
      },
    },
    {
      name: 'User login with a valid account',
      async run() {
        const res = await request('POST', '/auth/login', {
          body: { email: config.email, password: config.password },
        });
        assertStatus(res, 201);
        assertEqual(res.body.message, 'Login successful', 'message');
        assertExists(res.body.accessToken, 'accessToken');
        assertExists(res.body.refreshToken, 'refreshToken');
        assertEqual(res.body.user.email, config.email.toLowerCase(), 'user.email');
        session.accessToken = res.body.accessToken;
        session.user = res.body.user;
      },
    },
    {
      name: 'Login response never contains the password',
      async run() {
        requireLogin();
        const leaked = Object.keys(session.user).filter((key) => /password|token|hash/i.test(key));
        assertEqual(leaked.join(), '', 'secret fields in user');
      },
    },
    {
      name: 'Access token is a valid JWT for this user and expires',
      async run() {
        requireLogin();
        const parts = session.accessToken.split('.');
        assertEqual(parts.length, 3, 'JWT parts');
        const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        assertEqual(claims.sub, session.user.id, 'token owner');
        assertTrue(claims.exp > Date.now() / 1000, 'token should not be expired yet');
        assertTrue(claims.exp > claims.iat, 'token should have an expiry time');
      },
    },
    {
      // An unknown email is used on purpose: a wrong password on a real account counts
      // towards its lockout.
      name: 'Invalid login is rejected',
      async run() {
        const res = await request('POST', '/auth/login', {
          body: { email: UNKNOWN_EMAIL, password: 'WrongPassword123!' },
        });
        assertStatus(res, 401);
        assertEqual(res.body.message, 'Incorrect email or password.', 'message');
        assertTrue(!('accessToken' in res.body), 'no token may be returned');
      },
    },
    {
      name: 'Login with a badly formatted email is rejected',
      async run() {
        const res = await request('POST', '/auth/login', {
          body: { email: 'not-an-email', password: 'x' },
        });
        assertStatus(res, 400);
        assertContains(res.body.message, 'email must be an email', 'message');
      },
    },
    {
      name: 'Login with unexpected extra fields is rejected',
      async run() {
        const res = await request('POST', '/auth/login', {
          body: { email: UNKNOWN_EMAIL, password: 'x', role: 'admin' },
        });
        assertStatus(res, 400);
        assertContains(res.body.message, 'property role should not exist', 'message');
      },
    },
    {
      name: 'Protected endpoint accepts a valid token',
      async run() {
        requireLogin();
        const res = await get('/users/me', session.accessToken);
        assertStatus(res, 200);
        assertFields(res.body, ['id', 'email'], 'user');
      },
    },
    {
      name: 'Protected endpoint rejects a fake token',
      async run() {
        assertStatus(await get('/users/me', 'this.is.not-a-token'), 401);
      },
    },
    {
      name: 'Protected endpoint rejects a modified token',
      async run() {
        requireLogin();
        // Same header and signature, but the contents now claim to be an admin.
        const [header, payload, signature] = session.accessToken.split('.');
        const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        const forged = Buffer.from(JSON.stringify({ ...claims, role: 'admin' })).toString('base64url');
        assertStatus(await get('/users/me', `${header}.${forged}.${signature}`), 401);
      },
    },
    {
      name: 'Invalid refresh token is rejected',
      async run() {
        const res = await request('POST', '/auth/refresh', {
          body: { refreshToken: 'not-a-real-refresh-token' },
        });
        assertStatus(res, 401);
        assertEqual(res.body.message, 'Invalid refresh token', 'message');
      },
    },
  ],
};
