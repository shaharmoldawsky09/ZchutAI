// POST /api/voice/session: mints a short-lived OpenAI Realtime client secret for a signed-in user.
// The OpenAI API key never leaves the server. The browser connects to OpenAI directly with the secret.
import { createHash } from 'node:crypto';
import { json, sameOrigin, limited } from './http.js';
import { userOf } from './account.js';
import { sessionConfig } from './voice-config.js';

const MAX_SECONDS = 300;
const PER_USER_PER_HOUR = 10;
const OPENAI_URL = 'https://api.openai.com/v1/realtime/client_secrets';
const used = new Map();

function overUserCap(userId) {
  const now = Date.now();
  const recent = (used.get(userId) || []).filter((t) => now - t < 3_600_000);
  recent.push(now);
  used.set(userId, recent);
  return recent.length > PER_USER_PER_HOUR;
}

// Returns true when the request was the voice route.
export async function voice(req, res, pathname) {
  if (pathname !== '/api/voice/session') return false;
  // Every refusal is logged with its reason (never the key or the user), so a failing call is easy to explain.
  const refuse = (status, error) => { console.warn(`voice session refused: ${status} ${error}`); json(res, status, { ok: false, error }); return true; };
  if (req.method !== 'POST') return refuse(405, 'method_not_allowed');
  if (!sameOrigin(req)) return refuse(403, 'forbidden');
  if (limited(req, 'voice', 5)) return refuse(429, 'too_many_requests');
  if (process.env.VOICE_ENABLED === '0' || !process.env.OPENAI_API_KEY) return refuse(503, 'voice_unavailable');
  const user = await userOf(req);
  if (!user) return refuse(401, 'signed_out');
  if (overUserCap(user.id)) return refuse(429, 'too_many_requests');

  try {
    const upstream = await fetch(OPENAI_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
        // A stable hash, so OpenAI can attribute abuse without learning who the user is.
        'OpenAI-Safety-Identifier': createHash('sha256').update(String(user.id)).digest('hex').slice(0, 64),
      },
      body: JSON.stringify(sessionConfig(process.env.VOICE_MODEL || 'gpt-realtime-2.1')),
      signal: AbortSignal.timeout(15_000),
    });
    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || typeof data?.value !== 'string') {
      console.error('OpenAI client secret failed:', upstream.status);
      json(res, 502, { ok: false, error: 'voice_unavailable' });
      return true;
    }
    json(res, 200, { ok: true, secret: data.value, expiresAt: data.expires_at, maxSeconds: MAX_SECONDS });
  } catch (err) {
    console.error('OpenAI client secret failed:', err.message);
    json(res, 502, { ok: false, error: 'voice_unavailable' });
  }
  return true;
}
