'use strict';

/**
 * Test settings. Nothing secret is written here: the account comes from environment
 * variables, or from custom-tests/.env.test, which git ignores.
 */
const fs = require('node:fs');
const path = require('node:path');

const envFile = path.join(__dirname, '.env.test');
// Built into Node.js. Variables that are already set (for example in CI) win over the file.
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

module.exports = {
  baseUrl: (process.env.TEST_BASE_URL || 'http://localhost:3000/api').replace(/\/+$/, ''),
  email: (process.env.TEST_EMAIL || '').trim(),
  password: process.env.TEST_PASSWORD || '',
  timeoutMs: Number(process.env.TEST_TIMEOUT_MS) || 20000,
};
