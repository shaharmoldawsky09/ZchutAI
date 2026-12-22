// Tests the password-reset routes without the network: Neon Auth is replaced by a fetch stub.
// Run: npm run test:reset (needs no .env.local; the values below are dummies).
import http from 'node:http';

process.env.NEON_AUTH_BASE_URL = 'https://auth.test/api';
process.env.DATABASE_URL = 'postgres://u:p@localhost:5432/db?sslmode=require';

const upstream = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  if (!target.startsWith('https://auth.test/')) return realFetch(url, init);
  const body = init.body ? JSON.parse(init.body) : {};
  upstream.push({ path: target.replace('https://auth.test/api', ''), body });
  if (target.endsWith('/forget-password/email-otp')) return Response.json({ success: true });
  if (target.endsWith('/email-otp/reset-password')) {
    return body.otp === '123456'
      ? Response.json({ success: true })
      : Response.json({ code: 'INVALID_OTP', message: 'Invalid OTP for secret-detail' }, { status: 400 });
  }
  return Response.json(null, { status: 404 });
};

const logs = [];
for (const level of ['log', 'warn', 'error']) console[level] = (...a) => logs.push(a.join(' '));
const out = (line) => process.stdout.write(`${line}\n`);

const { account } = await import('../server/account.js');
const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://x').pathname;
  if (!(await account(req, res, pathname))) { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; out(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`); };
let n = 0;
const post = async (path, fields, { origin = base, ip } = {}) => {
  const res = await realFetch(`${base}/api/account/${path}`, {
    method: 'POST',
    headers: { 'x-forwarded-for': ip || `10.1.0.${++n}`, ...(origin && { Origin: origin }) },
    body: new URLSearchParams(fields),
  });
  return { status: res.status, text: await res.text() };
};
const calls = (path) => upstream.filter((c) => c.path === path);

// Asking for a code
let known = await post('forgot-password', { email: 'known@example.com' });
let unknown = await post('forgot-password', { email: 'nobody@example.com' });
check('code request is accepted', known.status === 200 && JSON.parse(known.text).ok === true);
check('answer is identical for every address', known.text === unknown.text && known.status === unknown.status);
check('Neon was asked for the code', calls('/forget-password/email-otp').length === 2);
check('bad email is refused before Neon', (await post('forgot-password', { email: 'nope' })).status === 400 && calls('/forget-password/email-otp').length === 2);
check('cross-site request is refused', (await post('forgot-password', { email: 'a@example.com' }, { origin: 'https://evil.example' })).status === 403);
check('request without Origin is refused', (await post('forgot-password', { email: 'a@example.com' }, { origin: null })).status === 403);

// Mail-bombing one address: the cap holds, and the answer does not change.
const before = calls('/forget-password/email-otp').length;
const bomb = [];
for (let i = 0; i < 6; i++) bomb.push(await post('forgot-password', { email: 'victim@example.com' }));
check('per-address cap: only 3 codes are requested', calls('/forget-password/email-otp').length - before === 3);
check('per-address cap: the caller sees no difference', new Set(bomb.map((r) => `${r.status} ${r.text}`)).size === 1);

// Resetting
const good = { email: 'known@example.com', code: '123456', password: 'a-new-password' };
let r = await post('reset-password', good);
check('right code resets the password', r.status === 200 && JSON.parse(r.text).ok === true);
check('Neon got the code and the new password', calls('/email-otp/reset-password').at(-1)?.body.otp === '123456' && calls('/email-otp/reset-password').at(-1)?.body.password === 'a-new-password');
const sent = calls('/email-otp/reset-password').length;
r = await post('reset-password', { ...good, code: '000000' });
check('wrong code gives one generic error', r.status === 400 && JSON.parse(r.text).error === 'invalid_code');
check('Neon text never reaches the browser', !r.text.includes('secret-detail') && !r.text.includes('INVALID_OTP'));
check('bad code formats are refused before Neon', (await Promise.all(['12345', '1234567', 'abcdef', '12 456', ''].map((c) => post('reset-password', { ...good, code: c })))).every((x) => x.status === 400) && calls('/email-otp/reset-password').length === sent + 1);
check('weak password is refused before Neon', (await post('reset-password', { ...good, password: 'short' })).status === 400 && calls('/email-otp/reset-password').length === sent + 1);
check('too long a password is refused', (await post('reset-password', { ...good, password: 'x'.repeat(129) })).status === 400);
check('reset from another site is refused', (await post('reset-password', good, { origin: 'https://evil.example' })).status === 403);

// Guessing codes for one address is capped.
const guesses = [];
for (let i = 0; i < 14; i++) guesses.push((await post('reset-password', { email: 'guess@example.com', code: String(100000 + i), password: 'a-new-password' })).status);
check('code guessing is capped per address', guesses.includes(429) && guesses.slice(0, 10).every((s) => s === 400), guesses.join(','));

// Logs
check('no code, password or email in the logs', !logs.join('\n').match(/123456|a-new-password|@example\.com/));

server.close();
out(failed ? `\n${failed} FAILED` : '\nAll reset checks passed');
process.exit(failed ? 1 : 0);
