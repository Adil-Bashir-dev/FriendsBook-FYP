'use strict';

/**
 * Custom assertions. Each one compares the actual result with the expected result and
 * throws an AssertionFailure when they differ. The runner turns that into [FAIL].
 */
class AssertionFailure extends Error {}

const show = (value) => {
  const text = JSON.stringify(value);
  return text && text.length > 120 ? `${text.slice(0, 120)}...` : String(text);
};

function fail(message) {
  throw new AssertionFailure(message);
}

function assertEqual(actual, expected, label = 'value') {
  if (actual !== expected) {
    fail(`${label}: expected ${show(expected)}, got ${show(actual)}`);
  }
}

function assertTrue(condition, message) {
  if (condition !== true) fail(message);
}

/** Checks the HTTP status code of a response from helpers.request(). */
function assertStatus(response, expected) {
  if (response.status !== expected) {
    const reason = response.body && response.body.message;
    fail(
      `HTTP status: expected ${expected}, got ${response.status}` +
        (reason ? ` (${show(reason)})` : ''),
    );
  }
}

/** Works for text (substring) and for arrays (item). */
function assertContains(container, item, label = 'value') {
  const ok =
    (typeof container === 'string' || Array.isArray(container)) && container.includes(item);
  if (!ok) fail(`${label}: expected ${show(container)} to contain ${show(item)}`);
}

function assertExists(value, label = 'value') {
  if (value === undefined || value === null || value === '') {
    fail(`${label}: expected a value, got ${show(value)}`);
  }
}

function assertArray(value, label = 'value') {
  if (!Array.isArray(value)) fail(`${label}: expected an array, got ${show(value)}`);
}

/** Checks that an object has every listed field (a field may be null). */
function assertFields(object, fields, label = 'object') {
  if (object === null || typeof object !== 'object') {
    fail(`${label}: expected an object, got ${show(object)}`);
  }
  const missing = fields.filter((field) => !(field in object));
  if (missing.length) fail(`${label}: missing field(s) ${missing.join(', ')}`);
}

module.exports = {
  AssertionFailure,
  assertEqual,
  assertTrue,
  assertStatus,
  assertContains,
  assertExists,
  assertArray,
  assertFields,
};
