// Serves the built site (dist/) and forwards the server-side routes to the backend service.
//   /api/*, /forms/101.pdf  →  BACKEND_URL
// The browser keeps talking to one origin, so the session cookie and the same-origin checks keep working.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./dist', import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const BACKEND = new URL(process.env.BACKEND_URL || 'http://127.0.0.1:3001');
const PROXIED = (p) => p.startsWith('/api/') || p === '/forms/101.pdf';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}

function proxy(req, res) {
  const forwarded = {
    ...req.headers,
    // The backend checks Origin against Host, so it must see the public host.
    'x-forwarded-for': [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', '),
    'x-forwarded-host': req.headers.host,
    'x-forwarded-proto': req.headers['x-forwarded-proto'] || 'http',
  };
  const upstream = http.request({
    protocol: BACKEND.protocol, hostname: BACKEND.hostname, port: BACKEND.port,
    path: req.url, method: req.method, headers: forwarded,
  }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  upstream.setTimeout(30_000, () => upstream.destroy(new Error('timeout')));
  upstream.on('error', (err) => {
    console.error(`${req.method} ${req.url} → backend failed:`, err.message);
    if (!res.headersSent) send(res, 502, JSON.stringify({ ok: false, error: 'backend_unavailable' }), { 'Content-Type': 'application/json; charset=utf-8' });
    else res.destroy();
  });
  req.pipe(upstream);
}

async function staticFile(res, pathname) {
  const relative = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  const target = path.join(ROOT, relative);
  const hidden = relative.split('/').some((part) => part.startsWith('.'));
  if (hidden || !target.startsWith(ROOT + path.sep)) return send(res, 404, 'Not found');
  try {
    return send(res, 200, await readFile(target), { 'Content-Type': TYPES[path.extname(target)] || 'application/octet-stream' });
  } catch {
    return send(res, 404, 'Not found');
  }
}

http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/health') return send(res, 200, 'ok');
    if (PROXIED(pathname)) return proxy(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return await staticFile(res, pathname);
  } catch (err) {
    console.error(`${req.method} ${req.url} failed:`, err.message);
    if (!res.headersSent) send(res, 500, 'Server error');
  }
}).listen(PORT, HOST, () => console.log(`ZchutAI frontend on http://localhost:${PORT} → backend ${BACKEND.origin}`));
