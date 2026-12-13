// Sign-up, sign-in and sign-out. Needs the Node server (server/account.js).
const $ = (id) => document.getElementById(id);
const form = $('form');
const SEGMENTS = { reserve: 'מילואים', family: 'משפחה', both: 'שניהם' };
const ERRORS = {
  missing_name: 'נא להזין שם',
  invalid_email: 'נא להזין כתובת אימייל תקינה',
  weak_password: 'הסיסמה צריכה להיות באורך 8 עד 128 תווים',
  email_taken: 'כבר יש חשבון עם האימייל הזה. אפשר להתחבר.',
  bad_credentials: 'האימייל או הסיסמה שגויים',
  too_many_requests: 'יותר מדי ניסיונות. נסו שוב בעוד דקה.',
};
let mode = 'sign-up';

function setMode(next) {
  mode = next;
  const up = mode === 'sign-up';
  $('title').textContent = up ? 'פתיחת חשבון' : 'התחברות';
  $('submit').textContent = up ? 'פתחו חשבון' : 'התחברו';
  form.elements.password.autocomplete = up ? 'new-password' : 'current-password';
  form.querySelectorAll('[data-up]').forEach((el) => { el.hidden = !up; });
  for (const [button, on] of [[$('modeUp'), up], [$('modeIn'), !up]]) {
    button.setAttribute('aria-pressed', String(on));
    button.classList.toggle('btn-primary', on);
    button.classList.toggle('btn-ghost', !on);
  }
  $('error').hidden = true;
}

function show(user) {
  $('unavailable').hidden = true;
  $('forms').hidden = Boolean(user);
  $('profile').hidden = !user;
  if (!user) return setMode('sign-in');
  $('title').textContent = 'החשבון שלי';
  $('pName').textContent = user.name;
  $('pEmail').textContent = user.email;
  $('pSegment').textContent = SEGMENTS[user.segment] || 'לא צוין';
}

async function post(path, fields) {
  const res = await fetch(`api/account/${path}`, { method: 'POST', body: new URLSearchParams(fields) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok !== true) throw new Error(data.error || String(res.status));
  return data;
}

$('modeUp').addEventListener('click', () => setMode('sign-up'));
$('modeIn').addEventListener('click', () => setMode('sign-in'));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('error').hidden = true;
  $('submit').disabled = true;
  try {
    const { user } = await post(mode, new FormData(form));
    form.reset();
    show(user);
    $('title').focus();
  } catch (err) {
    $('error').textContent = ERRORS[err.message] || 'משהו השתבש. נסו שוב בעוד רגע.';
    $('error').hidden = false;
  } finally {
    $('submit').disabled = false;
  }
});

$('signOut').addEventListener('click', async () => {
  try {
    await post('sign-out', {});
    show(null);
    $('title').focus();
  } catch (err) {
    console.error('Sign-out failed:', err);
  }
});

// On static-only hosting the API is missing, so the page keeps saying it is unavailable.
try {
  const res = await fetch('api/account', { cache: 'no-store' });
  if (res.status === 200) show((await res.json()).user);
  else if (res.status === 401) { $('unavailable').hidden = true; $('forms').hidden = false; setMode('sign-up'); }
} catch (err) {
  console.info('Account server not available:', err.message);
}
