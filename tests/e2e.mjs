// End-to-end check of the three Neon services against a running server (npm start).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createRealtimeClient } from '@neon/realtime/client';
import { BUCKET, STORED_FILES } from '../server/storage.js';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const email = `e2e-${Date.now()}@example.com`;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
};
const signUp = async (fields) => {
  const res = await fetch(`${BASE}/api/waitlist`, { method: 'POST', body: new URLSearchParams(fields) });
  return { status: res.status, ...(await res.json()) };
};

const db = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED.replace('sslmode=require', 'sslmode=verify-full') });
await db.connect();

const live = await (await fetch(`${BASE}/api/waitlist/live`)).json();
const client = createRealtimeClient({ url: live.url });
const subscription = client.subscribe(live.query);
const waitFor = (predicate, label) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`timed out waiting for ${label}`)), 20_000);
  const test = () => {
    const total = subscription.getSnapshot().data?.[0]?.total;
    if (total === undefined || !predicate(total)) return false;
    clearTimeout(timer);
    stop?.();
    resolve(total);
    return true;
  };
  let stop;
  if (!test()) stop = subscription.onChange(test);
});

try {
  console.log('\nRealtime + Postgres');
  const before = await waitFor(() => true, 'the first result');
  check('live query returns the current count', true, `total=${before}`);

  const started = Date.now();
  const first = await signUp({ email, name: 'E2E', segment: 'both' });
  check('POST /api/waitlist accepts a sign-up', first.ok === true && first.duplicate === false, `HTTP ${first.status}`);
  const { rows } = await db.query('SELECT id, name, segment FROM waitlist WHERE email = $1', [email]);
  check('row is stored in Postgres', rows.length === 1 && rows[0].segment === 'both', `id=${rows[0]?.id}`);
  const after = await waitFor((t) => t === before + 1, 'the new count');
  check('open subscription receives the change', after === before + 1, `total=${after} after ${Date.now() - started} ms`);

  const again = await signUp({ email, segment: 'both' });
  check('same email is not stored twice', again.duplicate === true);
  const bad = await signUp({ email: 'not-an-email', segment: 'both' });
  check('invalid email is rejected', bad.status === 400, bad.error);
  const bot = await signUp({ email: `bot-${email}`, segment: 'both', company: 'x' });
  const bots = await db.query('SELECT 1 FROM waitlist WHERE email = $1', [`bot-${email}`]);
  check('honeypot submission is not stored', bot.ok === true && bots.rowCount === 0);

  await db.query('DELETE FROM waitlist WHERE email = $1', [email]);
  const end = await waitFor((t) => t === before, 'the count after delete');
  check('subscription follows the delete (test row removed)', end === before, `total=${end}`);

  console.log('\nObject Storage');
  const file = STORED_FILES['/forms/101.pdf'];
  const res = await fetch(`${BASE}/forms/101.pdf`);
  const served = Buffer.from(await res.arrayBuffer());
  const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);
  const local = await readFile(new URL(`../website/${file.local}`, import.meta.url));
  check('form is served from the bucket', res.headers.get('x-served-from') === 'neon-object-storage', res.headers.get('x-served-from'));
  check('bytes match the official file', sha(served) === sha(local), `${served.length} bytes, sha256 ${sha(served)}`);
  const anonymous = await fetch(`${process.env.AWS_ENDPOINT_URL_S3.replace(/\/$/, '')}/${BUCKET}/${file.key}`);
  check('bucket refuses anonymous reads', !anonymous.ok, `HTTP ${anonymous.status}`);
} catch (err) {
  check('run completed', false, err.message);
} finally {
  await db.query('DELETE FROM waitlist WHERE email IN ($1, $2)', [email, `bot-${email}`]);
  client.close();
  await db.end();
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
