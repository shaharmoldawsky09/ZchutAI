// Accounts on Neon Auth (Managed Better Auth). The browser only talks to this server: Neon Auth
// cookies belong to neon.tech and browsers block them as third-party, so we hold our own.
import { pool } from './db.js';
import { json, sameOrigin, limited, readForm } from './http.js';

const AUTH_URL = process.env.NEON_AUTH_BASE_URL.replace(/\/$/, '');
const COOKIE = 'za_session';
const SEGMENTS = new Set(['reserve', 'family', 'both']);
const UPSTREAM_COOKIE = /^[\w.-]*session_token=[^;,\s]+$/;

// Returns "name=value" of the Neon Auth session cookie that our cookie wraps, or null.
function upstreamCookie(req) {
  const match = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!match) return null;
  const value = Buffer.from(match[1], 'base64url').toString('utf8');
  return UPSTREAM_COOKIE.test(value) ? value : null;
}

function ownCookie(req, value, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

// Re-issues the upstream session cookie, if there is one, as our own.
function sessionHeaders(req, response) {
  for (const header of response.headers.getSetCookie()) {
    const [pair, ...attributes] = header.split(';');
    if (!UPSTREAM_COOKIE.test(pair)) continue;
    const maxAge = attributes.map((a) => a.trim().match(/^max-age=(\d+)$/i)?.[1]).find(Boolean);
    return { 'Set-Cookie': ownCookie(req, Buffer.from(pair).toString('base64url'), maxAge || 604800) };
  }
  return {};
}

async function callAuth(req, path, { method = 'POST', body, cookie } = {}) {
  const response = await fetch(`${AUTH_URL}${path}`, {
    method,
    // Neon Auth accepts requests only from trusted origins. localhost is trusted by default.
    headers: {
      Origin: req.headers.origin || `http://${req.headers.host}`,
      ...(body && { 'Content-Type': 'application/json' }),
      ...(cookie && { Cookie: cookie }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  return { response, data: await response.json().catch(() => null) };
}

async function segmentOf(userId) {
  const { rows } = await pool.query('SELECT segment FROM account_profiles WHERE user_id = $1', [userId]);
  return rows[0]?.segment ?? null;
}

const publicUser = (user, segment) => ({ name: user.name, email: user.email, segment });

async function current(req, res) {
  const cookie = upstreamCookie(req);
  if (!cookie) return json(res, 401, { ok: false, error: 'signed_out' });
  const { response, data } = await callAuth(req, '/get-session', { method: 'GET', cookie });
  if (!data?.user) {
    return json(res, 401, { ok: false, error: 'signed_out' }, { 'Set-Cookie': ownCookie(req, '', 0) });
  }
  return json(res, 200, { ok: true, user: publicUser(data.user, await segmentOf(data.user.id)) }, sessionHeaders(req, response));
}

async function signUp(req, res, form) {
  const name = (form.get('name') || '').trim().slice(0, 80);
  const email = (form.get('email') || '').trim().toLowerCase();
  const password = form.get('password') || '';
  const segment = form.get('segment') || '';
  if (!name) return json(res, 400, { ok: false, error: 'missing_name' });
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(res, 400, { ok: false, error: 'invalid_email' });
  if (password.length < 8 || password.length > 128) return json(res, 400, { ok: false, error: 'weak_password' });
  if (!SEGMENTS.has(segment)) return json(res, 400, { ok: false, error: 'invalid_segment' });

  const { response, data } = await callAuth(req, '/sign-up/email', { body: { name, email, password } });
  if (!response.ok || !data?.user) {
    const taken = /exist/i.test(`${data?.code} ${data?.message}`);
    return json(res, taken ? 409 : 400, { ok: false, error: taken ? 'email_taken' : 'sign_up_failed' });
  }
  await pool.query(
    'INSERT INTO account_profiles (user_id, segment) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET segment = $2',
    [data.user.id, segment],
  );
  return json(res, 200, { ok: true, user: publicUser(data.user, segment) }, sessionHeaders(req, response));
}

async function signIn(req, res, form) {
  const email = (form.get('email') || '').trim().toLowerCase();
  const password = form.get('password') || '';
  const { response, data } = await callAuth(req, '/sign-in/email', { body: { email, password } });
  // One answer for a wrong password and an unknown email.
  if (!response.ok || !data?.user) return json(res, 401, { ok: false, error: 'bad_credentials' });
  return json(res, 200, { ok: true, user: publicUser(data.user, await segmentOf(data.user.id)) }, sessionHeaders(req, response));
}

async function signOut(req, res) {
  const cookie = upstreamCookie(req);
  if (cookie) await callAuth(req, '/sign-out', { body: {}, cookie });
  return json(res, 200, { ok: true }, { 'Set-Cookie': ownCookie(req, '', 0) });
}

const actions = { '/api/account/sign-up': signUp, '/api/account/sign-in': signIn, '/api/account/sign-out': signOut };

// Returns true when the request was one of the account routes.
export async function account(req, res, pathname) {
  if (pathname === '/api/account' && req.method === 'GET') { await current(req, res); return true; }
  const action = Object.hasOwn(actions, pathname) && actions[pathname];
  if (!action || req.method !== 'POST') return false;
  if (!sameOrigin(req)) json(res, 403, { ok: false, error: 'forbidden' });
  else if (limited(req, 'account', 20)) json(res, 429, { ok: false, error: 'too_many_requests' });
  else {
    const form = await readForm(req);
    if (!form) json(res, 413, { ok: false, error: 'too_large' });
    else await action(req, res, form);
  }
  return true;
}

// The signed-in user for this request, or null. Other routes use it to restrict access.
export async function userOf(req) {
  const cookie = upstreamCookie(req);
  if (!cookie) return null;
  try {
    const { data } = await callAuth(req, '/get-session', { method: 'GET', cookie });
    return data?.user ?? null;
  } catch (err) {
    console.error('Session lookup failed:', err.message);
    return null;
  }
}
