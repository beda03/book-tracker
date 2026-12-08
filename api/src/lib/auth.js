import { createRemoteJWKSet, jwtVerify } from 'jose';
import { HttpError } from './http.js';

const REQUIRED_SCOPE = 'access_as_user';
let remoteJwks;

function defaultKeySet(tenantId) {
  remoteJwks ??= createRemoteJWKSet(
    new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`),
  );
  return remoteJwks;
}

/**
 * Validates an Entra ID v2 access token: signature (JWKS), issuer, audience,
 * expiry and the delegated scope. Returns the caller identity.
 * `keySet` can be injected for tests.
 */
export async function verifyAccessToken(token, {
  tenantId = process.env.ENTRA_TENANT_ID,
  audience = process.env.API_CLIENT_ID,
  keySet = defaultKeySet(tenantId),
} = {}) {
  const { payload } = await jwtVerify(token, keySet, {
    issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
    audience,
    algorithms: ['RS256'],
  });
  const scopes = String(payload.scp ?? '').split(' ');
  if (!scopes.includes(REQUIRED_SCOPE)) throw new Error('missing scope');
  if (!payload.oid) throw new Error('missing oid');
  return { userId: payload.oid, name: payload.name ?? payload.preferred_username ?? '' };
}

/** Extracts and validates the Bearer token from a Functions HttpRequest. */
export async function requireUser(request, options) {
  const header = request.headers.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Missing bearer token');
  try {
    return await verifyAccessToken(token, options);
  } catch {
    throw new HttpError(401, 'Invalid token');
  }
}
