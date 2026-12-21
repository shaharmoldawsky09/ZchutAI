// The voice agent button: consent, a WebRTC call to OpenAI Realtime, and the closed set of page actions.
// Needs the Node server (it mints the key) and a signed-in user. Without them the button does not appear.
// Only the microphone audio and what the agent says leave the browser. Documents and wizard answers never do.
import { PAGES, validateToolCall, parseToolEvent, toolResultEvents, transcriptOf, EVENTS } from './voice-agent.js';
import { session } from './session.js';

const CALLS_URL = 'https://api.openai.com/v1/realtime/calls';
const CONSENT = 'zchutai-voice-consent';
const ON_CHECK_PAGE = () => location.pathname.endsWith('/check.html');

const MESSAGES = {
  signed_out: 'כדי לדבר עם הסוכן צריך להתחבר לחשבון.',
  voice_unavailable: 'הסוכן הקולי לא זמין כרגע. אפשר להמשיך למלא את הטופס ידנית.',
  too_many_requests: 'יותר מדי נסיונות. נסו שוב בעוד כמה דקות.',
  mic: 'לא הצלחנו להשתמש במיקרופון. בדקו את ההרשאה בדפדפן.',
  generic: 'החיבור לסוכן נכשל. אפשר להמשיך ידנית.',
};

let call = null;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Page actions the agent may trigger. Every argument was checked by validateToolCall first.
const ACTIONS = {
  go_to_page({ page }) {
    setTimeout(() => { location.href = PAGES[page]; }, 2500);
    return { ok: true, note: 'The page will open in a moment and the conversation will end. Tell the user to press the microphone again there.' };
  },
  set_check_field({ field, value }) {
    const control = ON_CHECK_PAGE() && document.getElementById('form')?.elements.namedItem(field);
    if (!control || !('value' in control)) return { ok: false, error: 'not_on_check_page' };
    control.value = value;
    if (control.value !== value) return { ok: false, error: 'value_not_available' };
    control.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true };
  },
  run_check() {
    const form = ON_CHECK_PAGE() && document.getElementById('form');
    if (!form) return { ok: false, error: 'not_on_check_page' };
    if (!form.reportValidity()) return { ok: false, error: 'required_field_missing', hint: 'days2026 is required' };
    form.requestSubmit();
    return { ok: true };
  },
  read_results() {
    const results = ON_CHECK_PAGE() && document.getElementById('results');
    if (!results || results.classList.contains('hidden')) return { ok: false, error: 'no_results_yet' };
    return { ok: true, text: results.innerText.slice(0, 3000) };
  },
};

function runTool(name, rawArguments) {
  const checked = validateToolCall(name, rawArguments);
  if (!checked.ok) return { ok: false, error: checked.error };
  try { return ACTIONS[checked.name](checked.args); } catch (err) {
    console.error('Voice tool failed:', err);
    return { ok: false, error: 'failed' };
  }
}

function build() {
  const status = el('p', { className: 'text-[14px] font-medium' });
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const log = el('ul', { className: 'mt-2 max-h-40 overflow-y-auto text-[14px] space-y-1' });
  const button = el('button', { type: 'button', className: 'rounded-full bg-brand text-white font-semibold px-5 h-12 shadow-l1 hover:bg-brand-deep' }, 'דברו עם הסוכן');
  button.setAttribute('aria-pressed', 'false');
  const panel = el('div', { className: 'fixed bottom-24 start-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-white border border-line shadow-l1 p-4' }, button, status, log);
  document.body.append(panel);
  return { panel, button, status, log };
}

function consent() {
  if (sessionStorage.getItem(CONSENT) === '1') return Promise.resolve(true);
  return new Promise((resolve) => {
    const dialog = el('dialog', { className: 'rounded-2xl p-6 max-w-md border border-line' },
      el('h2', { className: 'text-lg font-bold' }, 'לפני שמדברים'),
      el('p', { className: 'mt-2 text-[15px]' }, 'השיחה מתנהלת עם בינה מלאכותית של OpenAI. הקול שלכם והתמלול שלו נשלחים ל-OpenAI בזמן השיחה. מסמכים, מספרי זהות ותשובות בטפסים לא נשלחים. אל תקריאו פרטים אישיים כמו מספר זהות, כתובת או סיסמה. הסוכן לא קובע זכאות ואינו נותן ייעוץ.'));
    const ok = el('button', { className: 'rounded-xl bg-brand text-white font-semibold px-4 h-11', type: 'button' }, 'מסכימים, להתחיל');
    const no = el('button', { className: 'rounded-xl border border-line px-4 h-11', type: 'button' }, 'לא עכשיו');
    dialog.append(el('div', { className: 'mt-5 flex gap-3' }, ok, no));
    const done = (value) => { if (value) sessionStorage.setItem(CONSENT, '1'); dialog.close(); dialog.remove(); resolve(value); };
    ok.onclick = () => done(true);
    no.onclick = () => done(false);
    dialog.addEventListener('cancel', () => done(false));
    document.body.append(dialog);
    dialog.showModal();
  });
}

function addLine(ui, who, text) {
  if (!text) return;
  ui.log.append(el('li', { className: who === 'user' ? 'text-ink-muted' : 'text-ink' }, `${who === 'user' ? 'אתם: ' : 'הסוכן: '}${text}`));
  ui.log.scrollTop = ui.log.scrollHeight;
}

function stop(ui, message = 'השיחה הסתיימה.') {
  if (call) {
    clearTimeout(call.timer);
    call.stream?.getTracks().forEach((t) => t.stop());
    call.pc?.close();
    call = null;
  }
  ui.button.textContent = 'דברו עם הסוכן';
  ui.button.setAttribute('aria-pressed', 'false');
  ui.status.textContent = message;
}

// The status line for a visitor who is not signed in: the reason, and a link to the account page.
function showSignIn(ui) {
  stop(ui, '');
  ui.status.replaceChildren(MESSAGES.signed_out, ' ',
    el('a', { href: 'account.html', className: 'font-semibold text-brand underline underline-offset-4' }, 'להתחברות או הרשמה'));
}

async function start(ui) {
  if (!(await consent())) return;
  ui.status.textContent = 'מתחברים…';
  const res = await fetch('api/voice/session', { method: 'POST', cache: 'no-store' }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (data?.error === 'signed_out') return showSignIn(ui);
  if (!res?.ok || !data?.secret) return stop(ui, MESSAGES[data?.error] || MESSAGES.generic);

  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return stop(ui, MESSAGES.mic); }

  const pc = new RTCPeerConnection();
  const audio = el('audio', { autoplay: true });
  pc.ontrack = (e) => { audio.srcObject = e.streams[0]; };
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  const channel = pc.createDataChannel('oai-events');
  call = { pc, stream, timer: setTimeout(() => stop(ui, 'השיחה הסתיימה אחרי הזמן המרבי.'), data.maxSeconds * 1000) };

  channel.onmessage = (e) => {
    const line = transcriptOf(e.data);
    if (line) addLine(ui, line.who, line.text);
    const toolCall = parseToolEvent(e.data);
    if (toolCall) toolResultEvents(toolCall.callId, runTool(toolCall.name, toolCall.arguments)).forEach((ev) => channel.send(JSON.stringify(ev)));
    try { if (JSON.parse(e.data).type === EVENTS.error) console.error('Voice agent error event'); } catch { /* not JSON */ }
  };
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed', 'disconnected'].includes(pc.connectionState) && call?.pc === pc) stop(ui, MESSAGES.generic);
  };

  try {
    await pc.setLocalDescription(await pc.createOffer());
    const answer = await fetch(CALLS_URL, {
      method: 'POST', body: pc.localDescription.sdp,
      headers: { Authorization: `Bearer ${data.secret}`, 'Content-Type': 'application/sdp' },
    });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    await pc.setRemoteDescription({ type: 'answer', sdp: await answer.text() });
  } catch (err) {
    console.error('Voice connection failed:', err.message);
    return stop(ui, MESSAGES.generic);
  }
  ui.button.textContent = 'לסיום השיחה';
  ui.button.setAttribute('aria-pressed', 'true');
  ui.status.textContent = 'מקשיבים. אפשר לדבר.';
}

const { available, user } = await session;
if (available && 'RTCPeerConnection' in globalThis && navigator.mediaDevices) {
  const ui = build();
  if (!user) showSignIn(ui);
  // A visitor who is not signed in is sent to the account page, not asked for consent first.
  ui.button.addEventListener('click', () => (call ? stop(ui) : user ? start(ui) : showSignIn(ui)));
  globalThis.addEventListener('pagehide', () => call && stop(ui));
}
