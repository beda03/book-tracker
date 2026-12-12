// Minimal replacement for @azure/functions' app.http(): the endpoint files
// register { route, methods, handler } and src/server.js dispatches to them.
// Handlers get a Fetch-style Request (plus .params) and return
// { status, jsonBody?, headers? }.

const routes = [];

function compile(route) {
  const names = [];
  const pattern = route
    .split('/')
    .map((part) => {
      const m = part.match(/^\{(\w+)\}$/);
      if (m) {
        names.push(m[1]);
        return '([^/]+)';
      }
      return part.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^/api/${pattern}/?$`), names };
}

export const app = {
  http(name, { route, methods, handler }) {
    routes.push({ name, methods, handler, ...compile(route) });
  },
};

/** Returns { handler, params } or { status: 404|405 }. */
export function match(method, pathname) {
  let pathMatched = false;
  for (const r of routes) {
    const m = pathname.match(r.regex);
    if (!m) continue;
    pathMatched = true;
    if (!r.methods.includes(method)) continue;
    const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
    return { handler: r.handler, params };
  }
  return { status: pathMatched ? 405 : 404 };
}
