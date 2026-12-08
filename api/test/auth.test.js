import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from 'jose';
import { verifyAccessToken, requireUser } from '../src/lib/auth.js';

const tenantId = '11111111-1111-1111-1111-111111111111';
const audience = '22222222-2222-2222-2222-222222222222';
let privateKey, keySet, otherKey;

before(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
  keySet = createLocalJWKSet({ keys: [jwk] });
  otherKey = (await generateKeyPair('RS256')).privateKey;
});

function token({ key = privateKey, iss = `https://login.microsoftonline.com/${tenantId}/v2.0`, aud = audience, scp = 'access_as_user', exp = '1h' } = {}) {
  return new SignJWT({ scp, oid: 'user-1', name: 'Test User' })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);
}

const opts = () => ({ tenantId, audience, keySet });

test('valid token returns the user id', async () => {
  const user = await verifyAccessToken(await token(), opts());
  assert.equal(user.userId, 'user-1');
});

test('rejects wrong audience', async () => {
  await assert.rejects(verifyAccessToken(await token({ aud: 'someone-else' }), opts()));
});

test('rejects wrong issuer (other tenant)', async () => {
  await assert.rejects(verifyAccessToken(await token({ iss: 'https://login.microsoftonline.com/x/v2.0' }), opts()));
});

test('rejects missing scope', async () => {
  await assert.rejects(verifyAccessToken(await token({ scp: 'User.Read' }), opts()));
});

test('rejects bad signature', async () => {
  await assert.rejects(verifyAccessToken(await token({ key: otherKey }), opts()));
});

test('rejects expired token', async () => {
  await assert.rejects(verifyAccessToken(await token({ exp: Math.floor(Date.now() / 1000) - 60 }), opts()));
});

test('requireUser returns 401 without header', async () => {
  const request = { headers: new Headers() };
  await assert.rejects(requireUser(request, opts()), (err) => err.status === 401);
});

test('requireUser accepts Bearer token', async () => {
  const request = { headers: new Headers({ authorization: `Bearer ${await token()}` }) };
  const user = await requireUser(request, opts());
  assert.equal(user.userId, 'user-1');
});
