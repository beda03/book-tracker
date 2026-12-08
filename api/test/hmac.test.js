import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sign, verifySignature } from '../src/lib/hmac.js';

const secret = 'test-secret';
const body = '{"quoteId":"q1"}';
const now = 1_700_000_000;

test('accepts a valid signature', () => {
  const sig = sign(secret, String(now), body);
  assert.equal(verifySignature(secret, String(now), sig, body, now), true);
});

test('rejects a tampered body', () => {
  const sig = sign(secret, String(now), body);
  assert.equal(verifySignature(secret, String(now), sig, body + ' ', now), false);
});

test('rejects a wrong secret', () => {
  const sig = sign('other', String(now), body);
  assert.equal(verifySignature(secret, String(now), sig, body, now), false);
});

test('rejects old timestamps (replay)', () => {
  const sig = sign(secret, String(now - 3600), body);
  assert.equal(verifySignature(secret, String(now - 3600), sig, body, now), false);
});

test('rejects missing headers', () => {
  assert.equal(verifySignature(secret, null, null, body, now), false);
  assert.equal(verifySignature(undefined, String(now), 'ab', body, now), false);
});
