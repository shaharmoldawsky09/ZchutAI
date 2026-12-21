// Tests POST /api/voice/session without the network: Neon Auth and OpenAI are replaced by a fetch stub.
// Run: npm run test:voice (needs no .env.local; the values below are dummies).
import http from 'node:http';

process.env.NEON_AUTH_BASE_URL = 'https://auth.test/api';
process.env.DATABASE_URL = 'postgres://u:p@localhost:5432/db?sslmode=require';
process.env.OPENAI_API_KEY = 'sk-test-secret-key';

const calls = [];
let openaiStatus = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  if (target.startsWith('https://auth.test/')) {
    const signedIn = (init.headers?.Cookie || '').includes('good_session_token');
    return Response.json(signedIn ? { user: { id: 'user-1', name: 'Test' } } : null);
  }
  if (target.startsWith('https://api.openai.com/')) {
    calls.push({ url: target, headers: init.headers, body: JSON.parse(init.body) });
    return openaiStatus === 200
      ? Response.json({ value: 'ek_test_123', expires_at: 1700000060, session: {} }, { status: 201 })
      : Response.json({ error: 'nope' }, { status: openaiStatus });
  }
  return realFetch(url, init);
};

const { voice } = await import('../server/voice.js');
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://x').pathname;
  if (!(await voice(req, res, pathname))) { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`); };
const good = `za_session=${Buffer.from('x.good_session_token=abc').toString('base64url')}`;
// Each call gets its own client address, so the per-address rate limit does not leak between checks.
let n = 0;
const post = async ({ cookie = good, origin = base, method = 'POST' } = {}) => {
  const res = await realFetch(`${base}/api/voice/session`, {
    method,
    headers: { 'x-forwarded-for': `10.0.0.${++n}`, ...(origin && { Origin: origin }), ...(cookie && { Cookie: cookie }) },
  });
  return { status: res.status, text: await res.text() };
};

let r = await post();
const ok = JSON.parse(r.text);
check('signed-in user gets a secret', r.status === 200 && ok.secret === 'ek_test_123' && ok.maxSeconds === 300, `HTTP ${r.status}`);
check('OpenAI API key is never returned', !r.text.includes('sk-test'));
check('server called OpenAI with the key and a safety id', calls[0]?.headers.Authorization === 'Bearer sk-test-secret-key'
  && /^[0-9a-f]{64}$/.test(calls[0]?.headers['OpenAI-Safety-Identifier']) && !calls[0].headers['OpenAI-Safety-Identifier'].includes('user-1'));
const session = calls[0]?.body.session;
check('session config is set by the server', session?.type === 'realtime' && session.tools.length === 4 && /עברית/.test(session.instructions));
check('secret is short-lived', calls[0]?.body.expires_after.seconds <= 60);
check('tools expose no identity fields', !JSON.stringify(session?.tools).match(/idNumber|phone|street|password/));

r = await post({ cookie: null });
check('signed-out visitor is refused', r.status === 401);
r = await post({ cookie: `za_session=${Buffer.from('x.bad_session_token=abc').toString('base64url')}` });
check('invalid session is refused', r.status === 401);
r = await post({ origin: 'https://evil.example' });
check('cross-site request is refused', r.status === 403);
r = await post({ origin: null });
check('request without Origin is refused', r.status === 403);
r = await post({ method: 'GET' });
check('GET is refused', r.status === 405);

openaiStatus = 500;
r = await post();
check('OpenAI failure gives a generic 502', r.status === 502 && !r.text.includes('nope') && !r.text.includes('sk-test'));
openaiStatus = 200;

const sent = calls.length;
process.env.VOICE_ENABLED = '0';
r = await post();
check('kill switch turns the feature off', r.status === 503 && calls.length === sent);
delete process.env.VOICE_ENABLED;
const key = process.env.OPENAI_API_KEY;
delete process.env.OPENAI_API_KEY;
r = await post();
check('missing key turns the feature off', r.status === 503);
process.env.OPENAI_API_KEY = key;

// Rate limits: one address is capped per minute, and one user per hour.
const same = () => realFetch(`${base}/api/voice/session`, { method: 'POST', headers: { Origin: base, Cookie: good, 'x-forwarded-for': '10.9.9.9' } });
const statuses = [];
for (let i = 0; i < 7; i++) statuses.push((await same()).status);
check('one address is rate limited', statuses.includes(429), statuses.join(','));
let userCapped = false;
for (let i = 0; i < 15 && !userCapped; i++) userCapped = (await post()).status === 429;
check('one user is capped per hour', userCapped);

server.close();
console.log(failed ? `\n${failed} FAILED` : '\nAll voice checks passed');
process.exit(failed ? 1 : 0);
