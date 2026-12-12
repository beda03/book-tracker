// HTTP entry point for the container (Azure Container Apps).
import { createServer } from 'node:http';
import { match } from './lib/router.js';
import { loadSecrets } from './lib/secrets.js';
import './functions/books.js';
import './functions/quotes.js';
import './functions/webhook.js';

const PORT = Number(process.env.PORT || 8080);
const MAX_BODY = 64 * 1024;
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
);

const log = (level, ...args) =>
  console[level === 'error' ? 'error' : 'log'](new Date().toISOString(), level, ...args);
const context = { log: (...a) => log('info', ...a), error: (...a) => log('error', ...a) };

function corsHeaders(origin) {
  if (!origin || !allowedOrigins.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Body too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res, status, headers, body) {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  res.writeHead(status, {
    ...headers,
    ...(payload !== undefined && { 'Content-Type': 'application/json; charset=utf-8' }),
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(payload);
}

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const cors = corsHeaders(req.headers.origin);

  if (url.pathname === '/healthz') return send(res, 200, {}, { ok: true });
  if (req.method === 'OPTIONS') return send(res, 204, cors);

  const found = match(req.method, url.pathname);
  if (!found.handler) {
    return send(res, found.status, cors, { error: found.status === 405 ? 'Method not allowed' : 'Not found' });
  }

  try {
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const body = hasBody ? await readBody(req) : undefined;
    const request = new Request(url, { method: req.method, headers: req.headers, body });
    request.params = found.params;
    const result = await found.handler(request, context);
    send(res, result.status ?? 200, { ...cors, ...result.headers }, result.jsonBody);
  } catch (err) {
    if (err.status === 413) return send(res, 413, cors, { error: err.message });
    context.error(err);
    send(res, 500, cors, { error: 'Internal server error' });
  }
});

if (process.argv[1] === new URL(import.meta.url).pathname) {
  await loadSecrets(); // throws (container restarts) if Key Vault stays unreachable
  server.listen(PORT, () => log('info', `API listening on :${PORT}`));
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}
