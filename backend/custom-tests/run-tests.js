'use strict';

/**
 * Custom test runner: runs every test in order, prints PASS / FAIL / SKIP and a summary.
 * Exit code 0 = everything that ran passed. Exit code 1 = something failed.
 */
const config = require('./config');
const { SkipTest } = require('./helpers');
const { AssertionFailure } = require('./assertions');

// Authentication is first because the other suites reuse its login.
const suites = [
  require('./auth.test'),
  require('./users.test'),
  require('./posts.test'),
  require('./recommendations.test'),
  require('./chat.test'),
];

const COLORS = { PASS: 32, FAIL: 31, SKIP: 33 };
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const label = (result) =>
  useColor ? `\x1b[${COLORS[result]}m[${result}]\x1b[0m` : `[${result}]`;

/** Runs one test. An error never stops the run: it only marks this test as failed. */
async function runTest(test) {
  const startedAt = Date.now();
  let result = 'PASS';
  let reason = '';
  try {
    await test.run();
  } catch (error) {
    result = error instanceof SkipTest ? 'SKIP' : 'FAIL';
    reason =
      error instanceof SkipTest || error instanceof AssertionFailure
        ? error.message
        : `${error.name}: ${error.message}`;
  }
  return { name: test.name, result, reason, ms: Date.now() - startedAt };
}

async function main() {
  const wide = '='.repeat(60);
  const thin = '-'.repeat(60);
  console.log(`${wide}\nFRIENDSBOOK BACKEND AUTOMATION TESTS\n${wide}`);
  console.log(`Backend : ${config.baseUrl}`);
  console.log(`Runtime : Node.js ${process.version}, no testing framework`);

  if (!config.email || !config.password) {
    console.log('\nTEST_EMAIL and TEST_PASSWORD are not set. See custom-tests/README.md.');
    console.log('\nFINAL RESULT: NOT RUN');
    process.exitCode = 1;
    return;
  }

  const startedAt = Date.now();
  const results = [];
  for (const suite of suites) {
    console.log(`\n${suite.name}`);
    for (const test of suite.tests) {
      const outcome = await runTest(test);
      results.push(outcome);
      console.log(`  ${label(outcome.result)} ${outcome.name} (${outcome.ms} ms)`);
      if (outcome.reason) console.log(`         ${outcome.reason}`);
    }
  }

  const count = (result) => results.filter((item) => item.result === result).length;
  const failed = count('FAIL');
  const skipped = count('SKIP');
  console.log(`\n${thin}`);
  console.log(`Total Tests: ${results.length}`);
  console.log(`Passed: ${count('PASS')}`);
  console.log(`Failed: ${failed}`);
  console.log(`Skipped: ${skipped}`);
  console.log(`Time: ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
  console.log(thin);

  if (failed) console.log(`\nFINAL RESULT: ${failed} TEST(S) FAILED`);
  else if (skipped) console.log(`\nFINAL RESULT: PASSED, ${skipped} SKIPPED`);
  else console.log('\nFINAL RESULT: ALL TESTS PASSED');
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error('The test runner stopped unexpectedly:', error);
  process.exitCode = 1;
});
