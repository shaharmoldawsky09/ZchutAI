// Small request and response helpers shared by the API routes.
const MAX_BODY = 4096;

export function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}
export const json = (res, status, data, headers = {}) =>
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });

// A browser always sends Origin with a POST, so a mismatch is a cross-site request.
export const sameOrigin = (req) => URL.parse(req.headers.origin || '')?.host === req.headers.host;

// Small in-memory limit: `max` calls a minute per address and purpose.
const hits = new Map();
export function limited(req, purpose, max) {
  // Behind the frontend proxy the real client is the last address it appended.
  const forwarded = (req.headers["x-forwarded-for"] || "").split(",").pop().trim();
  const key = `${purpose}:${forwarded || req.socket.remoteAddress}`;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}

export async function readForm(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}
