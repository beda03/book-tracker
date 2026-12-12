import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSecrets } from '../src/lib/secrets.js';

const fakeClient = (failures = 0) => {
  let calls = 0;
  return {
    async getSecret(name) {
      calls++;
      if (calls <= failures) throw new Error('Forbidden');
      return { value: `value-of-${name}` };
    },
  };
};

test('skips Key Vault when no vault URL is configured', async () => {
  assert.equal(await loadSecrets({ vaultUrl: '' }), false);
});

test('loads all secrets into the environment', async () => {
  delete process.env.WEBHOOK_SECRET;
  assert.equal(await loadSecrets({ vaultUrl: 'https://kv.test', client: fakeClient() }), true);
  assert.equal(process.env.WEBHOOK_SECRET, 'value-of-webhook-secret');
  assert.equal(process.env.AWS_ACCESS_KEY_ID, 'value-of-aws-access-key-id');
});

test('retries while RBAC propagates, then gives up', async () => {
  assert.equal(await loadSecrets({ vaultUrl: 'https://kv.test', client: fakeClient(2), delayMs: 1 }), true);
  await assert.rejects(loadSecrets({ vaultUrl: 'https://kv.test', client: fakeClient(99), attempts: 2, delayMs: 1 }));
});
