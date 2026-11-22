process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCipherSuite, randomToken, sha256 } = require('../src/utils/crypto');

const cipher = createCipherSuite('b'.repeat(64));

test('AES-256-GCM round-trips and uses a fresh IV each time', () => {
  const a = cipher.encrypt('+20 100 123 4567');
  const b = cipher.encrypt('+20 100 123 4567');
  assert.notEqual(a, b);
  assert.ok(!a.includes('4567'), 'ciphertext must not contain the plain text');
  assert.equal(cipher.decrypt(a), '+20 100 123 4567');
});

test('tampered ciphertext is rejected (authenticated encryption)', () => {
  const parts = cipher.encrypt('secret').split('.');
  parts[2] = Buffer.from('tampered').toString('base64url');
  assert.throws(() => cipher.decrypt(parts.join('.')));
});

test('empty values stay null', () => {
  assert.equal(cipher.encrypt(''), null);
  assert.equal(cipher.decrypt(null), null);
});

test('rejects weak keys', () => {
  assert.throws(() => createCipherSuite('short'));
});

test('tokens are 256-bit hex and hashing is deterministic', () => {
  const t = randomToken();
  assert.match(t, /^[0-9a-f]{64}$/);
  assert.notEqual(t, randomToken());
  assert.equal(sha256(t), sha256(t));
  assert.notEqual(sha256(t), t);
});
