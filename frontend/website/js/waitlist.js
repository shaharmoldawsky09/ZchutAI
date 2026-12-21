// Waitlist form and live sign-up count. Both need the Node server (server/server.js).
// On static-only hosting the API is missing, so the form stays disabled and says so.
const form = document.getElementById('waitlist');
const btn = document.getElementById('submitBtn');
const label = document.getElementById('submitLabel');
const icon = document.getElementById('submitIcon');
const formErr = document.getElementById('formErr');
const counter = document.getElementById('waitlistCount');
let open = false;

async function fetchLive() {
  const res = await fetch('api/waitlist/live', { cache: 'no-store' });
  if (!res.ok) throw new Error(`live count: ${res.status}`);
  return res.json();
}

function openForm() {
  open = true;
  document.getElementById('formSoon').classList.add('hidden');
  label.textContent = 'שמרו לי מקום';
  icon.classList.remove('hidden');
  btn.disabled = false;
  btn.classList.remove('!cursor-not-allowed');
}

async function showCount({ url, query }) {
  const { createRealtimeClient } = await import('../vendor/realtime-client.js');
  const subscription = createRealtimeClient({ url }).subscribe(query);
  subscription.onChange(({ data }) => {
    const total = data?.[0]?.total ?? 0;
    counter.textContent = `ברשימת ההמתנה: ${total.toLocaleString('he-IL')}`;
    counter.classList.toggle('hidden', total < 1);
  });
  // A sealed query is short-lived: fetch a new one shortly before it expires.
  const schedule = (expiresAt) => setTimeout(async () => {
    try {
      const next = (await fetchLive()).query;
      subscription.renew(next);
      schedule(next.expiresAt);
    } catch (err) {
      console.warn('Live count renewal failed:', err);
      schedule(Date.now() + 40_000);
    }
  }, Math.max(expiresAt - Date.now() - 10_000, 5_000));
  schedule(query.expiresAt);
}

function setLoading(on) {
  btn.disabled = on;
  label.textContent = on ? 'שולחים…' : 'שמרו לי מקום';
  icon.textContent = on ? 'progress_activity' : 'arrow_back';
  icon.classList.toggle('animate-spin', on);
}

function showDone() {
  const name = form.elements['name'].value.trim();
  document.getElementById('doneName').textContent = name ? name + ' 🎉' : '🎉';
  document.getElementById('formFields').classList.add('hidden');
  document.getElementById('formDone').classList.remove('hidden');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formErr.classList.add('hidden');
  const email = form.elements['email'];
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim());
  document.getElementById('emailErr').classList.toggle('hidden', ok);
  email.classList.toggle('!border-red-500', !ok);
  email.classList.toggle('bg-red-50', !ok);
  email.setAttribute('aria-invalid', String(!ok));
  if (!ok) { email.focus(); return; }
  if (!open) return;

  // Only these fields leave the browser.
  const body = new URLSearchParams({
    name: form.elements['name'].value.trim(),
    email: email.value.trim(),
    segment: form.elements['segment'].value,
    company: form.elements['company'].value,
  });

  setLoading(true);
  try {
    const res = await fetch('api/waitlist', { method: 'POST', body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok !== true) throw new Error(data.error || res.status);
    showDone();
  } catch (err) {
    console.error('Waitlist submit failed:', err);
    formErr.classList.remove('hidden');
  } finally {
    setLoading(false);
  }
});

try {
  const live = await fetchLive();
  openForm();
  await showCount(live);
} catch (err) {
  console.info('Waitlist server not available:', err.message);
}
