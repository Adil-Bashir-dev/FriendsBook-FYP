# FriendsBook Custom Backend Automation Tests

45 automated tests for the FriendsBook backend, written in plain Node.js without a testing framework. They send real HTTP requests to the running backend and check the answers.

## 1. What is automated testing?

A script does the checking instead of a person. It sends a request, compares the actual answer with the expected answer, and reports PASS or FAIL. The same checks can be repeated at any time with one command.

## 2. Why plain Node.js?

- It shows how testing works inside: request, compare, report.
- Nothing has to be installed. It uses only features built into Node.js, such as `fetch()`.
- The tests do not import any application code. They use the API from outside, as the frontend does.

The project also has Jest unit tests in `src/`, which check single services. These custom tests check the running API as a whole.

## 3. Files

| File | Purpose |
|---|---|
| `config.js` | Backend address, test account and time limit |
| `helpers.js` | HTTP request helper, shared login, safety guard |
| `assertions.js` | Custom checks such as `assertEqual()` and `assertStatus()` |
| `auth.test.js` | Health, login, invalid login, tokens (11 tests) |
| `users.test.js` | Profile, friends, unauthorized requests (8 tests) |
| `posts.test.js` | Posts, comments, reels, stories (11 tests) |
| `recommendations.test.js` | Home feed and interest matching (8 tests) |
| `chat.test.js` | Conversations and message history (7 tests) |
| `run-tests.js` | Runs everything and prints the report |

## 4. How to run

Needs Node.js 22 and a running backend. All commands are run in the `backend` folder.

**Once:** create the file `custom-tests/.env.test` with a test account. Git ignores this file.

```
TEST_EMAIL=your-test-account@example.com
TEST_PASSWORD='your-password'
```

**Every time:**

```
npm run test:custom
```

Optional settings: `TEST_BASE_URL` (default `http://localhost:3000/api`) and `TEST_TIMEOUT_MS` (default `20000`).

Check the password before running. The backend locks an account for 15 minutes after 5 wrong passwords in a row.

## 5. How it works

**Request helper.** `request(method, path, { token, body })` calls `fetch()`, adds the JSON and authorization headers, applies a time limit, and returns `{ status, body, durationMs }`. If the backend is off, it gives a clear error.

**Assertions.** Each one compares actual with expected and throws an error if they differ:

```js
function assertEqual(actual, expected, label = 'value') {
  if (actual !== expected) {
    fail(`${label}: expected ${show(expected)}, got ${show(actual)}`);
  }
}
```

**Test runner.** It runs each test inside `try / catch`, so one failure does not stop the others:

| Result | Meaning |
|---|---|
| `[PASS]` | The test finished without an error |
| `[FAIL]` | A check did not match, or the backend did not answer. The reason is printed below it |
| `[SKIP]` | The test could not run, for example because the login failed or there was no data to check |

## 6. Safety

The tests only read data. A guard in `helpers.js` refuses any request that could change data before it is sent. This includes some GET endpoints that also write, such as notifications.

- Write endpoints (POST, PUT, PATCH, DELETE) are called only **without** a token, to prove that the backend answers 401.
- The one exception is a single successful login per run. As with any login, the backend saves a new session value on that account.
- Invalid login uses an email address that cannot exist, so no real account can be locked.

**Not covered**, because these change data: registration and OTP, creating or deleting posts, reactions, comments, sending messages, friend requests, uploads, moderation decisions, marketplace orders and payments. They should be tested against a separate test database.

## 7. GitHub Actions (CI/CD)

The runner is ready for a pipeline. It needs no keyboard input, reads its settings from environment variables, and exits with code `0` when no test fails or `1` when any test fails. GitHub Actions marks the step as failed on `1`.

```yaml
- name: Custom API tests
  working-directory: backend
  run: npm run test:custom
  env:
    TEST_BASE_URL: http://localhost:3000/api
    TEST_EMAIL: ${{ secrets.TEST_EMAIL }}
    TEST_PASSWORD: ${{ secrets.TEST_PASSWORD }}
```

This is an example; no workflow has been added yet. Earlier steps in the workflow must start the backend with a separate test database that contains the test account.
