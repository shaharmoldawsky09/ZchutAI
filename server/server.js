// Serves the built site and the only server-side feature: the waitlist.
//   POST /api/waitlist       → Postgres
//   GET  /api/waitlist/live  → a sealed Neon Realtime query for the sign-up count
//   GET  /forms/101.pdf      → Neon Object Storage
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { createRealtime, rawSql } from '@neon/realtime/server';
import { pool } from './db.js';
import { s3, BUCKET, STORED_FILES } from './storage.js';

const ROOT = fileURLToPath(new URL('../dist', import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const SEGMENTS = new Set(['reserve', 'family', 'both']);
const MAX_BODY = 4096;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8',
};

const realtime = createRealtime({
  secret: process.env.NEON_REALTIME_SECRET,
  db: new URL(process.env.DATABASE_URL).pathname.slice(1),
});
// The browser can't read or change a sealed query, and its result is a number only.
const countQuery = rawSql('SELECT count(*)::int AS total FROM waitlist');

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}
const json = (res, status, data) =>
  send(res, status, JSON.stringify(data), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });

// Small in-memory limit against form spam: 10 sign-ups a minute per address.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 10;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function signUp(req, res) {
  // Refuse cross-site posts: a browser always sends Origin with them.
  const origin = req.headers.origin;
  if (origin && URL.parse(origin)?.host !== req.headers.host) return json(res, 403, { ok: false, error: 'forbidden' });
  if (limited(req.socket.remoteAddress)) return json(res, 429, { ok: false, error: 'too_many_requests' });

  const body = await readBody(req);
  if (body === null) return json(res, 413, { ok: false, error: 'too_large' });
  const p = new URLSearchParams(body);

  // Honeypot: real users never fill the hidden "company" field.
  if (p.get('company')) return json(res, 200, { ok: true });

  const email = (p.get('email') || '').trim().toLowerCase();
  const name = (p.get('name') || '').trim().slice(0, 80);
  const segment = p.get('segment') || '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, 400, { ok: false, error: 'invalid_email' });
  if (!SEGMENTS.has(segment)) return json(res, 400, { ok: false, error: 'invalid_segment' });

  const { rowCount } = await pool.query(
    'INSERT INTO waitlist (email, name, segment) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING',
    [email, name, segment],
  );
  return json(res, 200, { ok: true, duplicate: rowCount === 0 });
}

async function liveCount(res) {
  const sealed = await realtime.seal({ query: countQuery });
  return json(res, 200, { url: process.env.NEON_REALTIME_URL, query: sealed });
}

async function storedFile(res, file) {
  let body;
  let source = 'neon-object-storage';
  try {
    const object = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: file.key }));
    body = Buffer.from(await object.Body.transformToByteArray());
  } catch (err) {
    // Form filling must keep working when storage is down. The header says which copy was served.
    console.error(`Object storage read failed for ${file.key}:`, err.message);
    body = await readFile(path.join(ROOT, file.local));
    source = 'local-fallback';
  }
  return send(res, 200, body, { 'Content-Type': file.type, 'X-Served-From': source });
}

async function staticFile(res, pathname) {
  const relative = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  const target = path.join(ROOT, relative);
  const hidden = relative.split('/').some((part) => part.startsWith('.'));
  if (hidden || !target.startsWith(ROOT + path.sep)) return send(res, 404, 'Not found');
  try {
    const body = await readFile(target);
    return send(res, 200, body, { 'Content-Type': TYPES[path.extname(target)] || 'application/octet-stream' });
  } catch {
    return send(res, 404, 'Not found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/api/waitlist' && req.method === 'POST') return await signUp(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (pathname === '/api/waitlist/live') return await liveCount(res);
    if (Object.hasOwn(STORED_FILES, pathname)) return await storedFile(res, STORED_FILES[pathname]);
    return await staticFile(res, pathname);
  } catch (err) {
    console.error(`${req.method} ${req.url} failed:`, err.message);
    if (!res.headersSent) json(res, 500, { ok: false, error: 'server_error' });
  }
});

server.listen(PORT, HOST, () => console.log(`ZchutAI on http://localhost:${PORT}`));
