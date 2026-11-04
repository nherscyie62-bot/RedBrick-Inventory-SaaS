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
