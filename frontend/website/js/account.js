// Sign-up, sign-in, sign-out and password reset by an emailed code. Needs the Node server (server/account.js).
import { session, showUser } from './session.js';

const $ = (id) => document.getElementById(id);
const form = $('form');
const SEGMENTS = { reserve: 'מילואים', family: 'משפחה', both: 'שניהם' };
const ERRORS = {
  missing_name: 'נא להזין שם',
  invalid_email: 'נא להזין כתובת אימייל תקינה',
  weak_password: 'הסיסמה צריכה להיות באורך 8 עד 128 תווים',
  email_taken: 'כבר יש חשבון עם האימייל הזה. אפשר להתחבר.',
  bad_credentials: 'האימייל או הסיסמה שגויים',
  invalid_code: 'הקוד שגוי או שפג תוקפו. אפשר לבקש קוד חדש.',
  too_many_requests: 'יותר מדי ניסיונות. נסו שוב בעוד דקה.',
};
let mode = 'sign-up';

const TEXTS = {
  'sign-up': ['פתיחת חשבון', 'פתחו חשבון'],
  'sign-in': ['התחברות', 'התחברו'],
  forgot: ['שחזור סיסמה', 'שלחו לי קוד'],
  reset: ['בחירת סיסמה חדשה', 'שנו סיסמה'],
};
const PATHS = { forgot: 'forgot-password', reset: 'reset-password' };

function setMode(next) {
  mode = next;
  const up = mode === 'sign-up';
  const recovering = mode === 'forgot' || mode === 'reset';
  [$('title').textContent, $('submit').textContent] = TEXTS[mode];
  form.elements.password.autocomplete = mode === 'sign-in' ? 'current-password' : 'new-password';
  $('passwordLabel').textContent = mode === 'reset' ? 'סיסמה חדשה' : 'סיסמה';
  form.querySelectorAll('[data-up]').forEach((el) => { el.hidden = !(up || (mode === 'reset' && 'reset' in el.dataset)); });
  form.querySelectorAll('[data-reset]:not([data-up])').forEach((el) => { el.hidden = mode !== 'reset'; });
  $('passwordBox').hidden = mode === 'forgot';
  form.elements.password.required = mode !== 'forgot';
  $('forgot').hidden = mode !== 'sign-in';
  $('back').hidden = !recovering;
  $('modeGroup').hidden = recovering;
  for (const [button, on] of [[$('modeUp'), up], [$('modeIn'), !up]]) {
    button.setAttribute('aria-pressed', String(on));
    button.classList.toggle('btn-primary', on);
    button.classList.toggle('btn-ghost', !on);
  }
  $('error').hidden = true;
  $('notice').hidden = true;
}

function show(user) {
  showUser(user);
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
$('forgot').addEventListener('click', () => { setMode('forgot'); $('title').focus(); });
$('back').addEventListener('click', () => { setMode('sign-in'); $('title').focus(); });

function notify(text) {
  $('notice').textContent = text;
  $('notice').hidden = false;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('error').hidden = true;
  $('submit').disabled = true;
  try {
    if (mode === 'forgot') {
      await post(PATHS.forgot, { email: form.elements.email.value });
      setMode('reset');
      // The same message for every address, so it never says whether an account exists.
      notify('אם יש חשבון עם האימייל הזה, נשלח אליו קוד. הוא תקף לשעה. אם לא הגיע, בדקו גם בספאם.');
      $('title').focus();
      return;
    }
    if (mode === 'reset') {
      const email = form.elements.email.value;
      await post(PATHS.reset, { email, code: form.elements.code.value, password: form.elements.password.value });
      form.reset();
      form.elements.email.value = email;
      setMode('sign-in');
      notify('הסיסמה שונתה. אפשר להתחבר עם הסיסמה החדשה.');
      $('title').focus();
      return;
    }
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
const { available, user } = await session;
if (user) show(user);
else if (available) { $('unavailable').hidden = true; $('forms').hidden = false; setMode('sign-up'); }
