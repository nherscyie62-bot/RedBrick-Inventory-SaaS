import assert from 'node:assert/strict';
import test from 'node:test';
import { getClerkPublishableKey } from './clerk-config.ts';

const fixtureKey = (mode) =>
  `pk_${mode}_${Buffer.from('clerk.login.example$').toString('base64')}`;

test('preserves an external production Clerk instance instead of deriving a Railway host', () => {
  const key = fixtureKey('live');
  assert.equal(getClerkPublishableKey(key), key);
});

test('preserves the configured development Clerk instance', () => {
  const key = fixtureKey('test');
  assert.equal(getClerkPublishableKey(key), key);
});

test('removes surrounding whitespace without changing the configured instance', () => {
  const key = fixtureKey('live');
  assert.equal(getClerkPublishableKey(`  ${key}\n`), key);
});

test('reports missing or blank configuration instead of inventing an instance', () => {
  assert.equal(getClerkPublishableKey(undefined), undefined);
  assert.equal(getClerkPublishableKey(''), undefined);
  assert.equal(getClerkPublishableKey('   '), undefined);
});

test('rejects a key with an empty decoded host before Clerk builds a malformed script URL', () => {
  const emptyHostKey = `pk_live_${Buffer.from('$').toString('base64')}`;
  assert.equal(getClerkPublishableKey(emptyHostKey), undefined);
});

test('rejects truncated values and the wrong credential type', () => {
  for (const value of ['pk_live_', 'pk_live_not-a-complete-key', 'sk_live_not-a-publishable-key']) {
    assert.equal(getClerkPublishableKey(value), undefined);
  }
});

test('rejects decoded URLs, paths and missing domain terminators', () => {
  for (const decoded of ['https://clerk.login.example$', 'clerk.login.example/path$', 'clerk.login.example']) {
    const key = `pk_live_${Buffer.from(decoded).toString('base64')}`;
    assert.equal(getClerkPublishableKey(key), undefined);
  }
});
