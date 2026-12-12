import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.ALLOWED_ORIGINS = 'https://web.example';
process.env.WEBHOOK_SECRET = 'test-secret';
process.env.ENTRA_TENANT_ID = '00000000-0000-0000-0000-000000000000';
process.env.API_CLIENT_ID = '11111111-1111-1111-1111-111111111111';

const { server } = await import('../src/server.js');
let base;

before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('health check', async () => {
  const res = await fetch(`${base}/healthz`);
  assert.equal(res.status, 200);
});

test('unknown route is 404, wrong method is 405', async () => {
  assert.equal((await fetch(`${base}/api/nope`)).status, 404);
  assert.equal((await fetch(`${base}/api/books`, { method: 'PUT' })).status, 405);
});

test('CORS preflight only for allowed origins', async () => {
  const ok = await fetch(`${base}/api/books`, { method: 'OPTIONS', headers: { Origin: 'https://web.example' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://web.example');
  const bad = await fetch(`${base}/api/books`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('user endpoints require a bearer token', async () => {
  const res = await fetch(`${base}/api/books`);
  assert.equal(res.status, 401);
});

test('route params reach the handler (token checked first)', async () => {
  const res = await fetch(`${base}/api/books/abc/quotes`, { headers: { Authorization: 'Bearer x' } });
  assert.equal(res.status, 401);
});

test('webhook rejects a bad signature', async () => {
  const res = await fetch(`${base}/api/internal/quotes/processed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Timestamp': `${Math.floor(Date.now() / 1000)}`, 'X-Signature': 'bad' },
    body: '{}',
  });
  assert.equal(res.status, 401);
});
