// benefits.html: collects what the user says they have, shows up to MAX_RESULTS benefits,
// and prepares redemption. It never signs in, submits or stores anything.
import { matchBenefits, parseCommand, isStale, MAX_RESULTS } from './private-benefits.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const heDate = (d) => d.split('-').reverse().join('.');
const now = new Date();
const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const HELP = 'אפשר לכתוב: "ממש 2", "הציגו הכל", "קניות", "פנאי", "נופש", "תקשורת", "ביטוח" או "עזרה".';

let data;
let profile = null;
let shown = [];
let current = null;
let filter;

const checkbox = (name, value, label) => `<label class="flex items-center gap-3 rounded-xl border border-line px-4 py-3 cursor-pointer has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
  <input type="checkbox" name="${name}" value="${esc(value)}" class="h-5 w-5 accent-[#1E40AF]"><span class="text-[14.5px]">${esc(label)}</span></label>`;

function renderForm() {
  $('memberships').innerHTML = data.providers.filter((p) => p.membership).map((p) => checkbox('membership', p.id, p.membership)).join('');
  $('categories').innerHTML = Object.entries(data.categories).map(([id, label]) => checkbox('category', id, label)).join('');
  $('questions').innerHTML = data.questions.map((q) => `<label class="block text-[14px] font-semibold" data-provider="${esc(q.provider)}" hidden>${esc(q.label)}
    <select name="${esc(q.field)}" class="field mt-1.5 font-normal"><option value="">לא יודע/ת</option><option value="yes">כן</option><option value="no">לא</option></select></label>`).join('');
  $('submit').disabled = false;
}

// A follow-up question is shown only when its company was ticked.
$('form').addEventListener('change', () => {
  const mine = [...document.querySelectorAll('input[name=membership]:checked')].map((i) => i.value);
  for (const el of $('questions').children) el.hidden = !mine.includes(el.dataset.provider);
  // After the first search the list follows the form, so it never shows an earlier choice.
  if (profile) {
    profile = readProfile();
    $('reply').textContent = '';
    show(filter);
  }
});

function readProfile() {
  const values = (name) => [...document.querySelectorAll(`input[name=${name}]:checked`)].map((i) => i.value);
  const p = { memberships: values('membership'), categories: values('category') };
  for (const q of data.questions) {
    const v = $('form').elements[q.field].value;
    if (v && p.memberships.includes(q.provider)) p[q.field] = v === 'yes';
  }
  return p;
}

function card({ benefit, provider, conditions, status }, i) {
  const badge = status === 'yes'
    ? `<span class="rounded-full bg-money-soft border border-money-line text-money-text text-[12px] font-medium px-2.5 py-1 whitespace-nowrap">${benefit.requires ? 'מתאים לפרטים שלכם' : 'פתוח לכולם'}</span>`
    : '<span class="rounded-full bg-warn-soft border border-warn-line text-warn-text text-[12px] font-medium px-2.5 py-1 whitespace-nowrap">חסר מידע</span>';
  const list = conditions.map((c) => `<li><b class="font-medium">${c.result ? 'מתקיים' : 'לבדיקה'}:</b> ${esc(c.label)}</li>`).join('');
  return `<li class="rounded-[20px] bg-white border border-line shadow-l1 p-5">
    <div class="flex items-start justify-between gap-3"><h3 class="font-bold text-[17px]"><span class="num text-ink-faint">${i + 1}.</span> ${esc(benefit.title)}</h3>${badge}</div>
    <p class="text-[13px] text-ink-faint">${esc(provider.name)} · ${esc(data.categories[benefit.category])}</p>
    <p class="mt-3 text-[15.5px] font-medium">${esc(benefit.value)}</p>
    ${benefit.terms ? `<p class="mt-1 text-[14px] text-ink-muted">${esc(benefit.terms)}</p>` : ''}
    ${list ? `<ul class="mt-2 text-[14px] text-ink-muted">${list}</ul>` : ''}
    <p class="mt-2 text-[13px] text-ink-faint">${benefit.validUntil ? `בתוקף עד ${heDate(benefit.validUntil)}` : 'לא פורסם תאריך תפוגה'} · נבדק ב-${heDate(benefit.checkedAt)}</p>
    ${isStale(benefit.checkedAt, today) ? '<p class="mt-1 text-[13px] text-warn-text">הבדיקה ישנה – כדאי לאמת מול החברה.</p>' : ''}
    <div class="mt-3 flex flex-wrap items-center gap-4">
      <button type="button" class="btn btn-primary" data-redeem="${i}" aria-label="ממשו את הטבה ${i + 1}: ${esc(benefit.title)}">ממשו</button>
      <a href="${esc(benefit.url)}" target="_blank" rel="noopener noreferrer" class="text-[13.5px] font-medium text-brand underline">מקור: ${esc(provider.name)}</a>
    </div>
  </li>`;
}

function show(category) {
  const { results, total } = matchBenefits(profile, data, today, { category });
  shown = results;
  filter = category;
  $('results').hidden = false;
  const count = total === 1 ? 'מוצגת הטבה אחת מתאימה.' : `מוצגות ${results.length} מתוך ${total} הטבות מתאימות (עד ${MAX_RESULTS}).`;
  $('summary').textContent = results.length
    ? `${category ? data.categories[category] + ': ' : ''}${count}`
    : 'לא נמצאו הטבות מתאימות. נסו לסמן עוד כרטיסים או מועדונים, או כתבו "הציגו הכל".';
  $('list').innerHTML = results.map(card).join('');
}

function openRedeem(i) {
  current = shown[i];
  if (!current) return false;
  const { benefit, provider } = current;
  $('dTitle').textContent = benefit.title;
  $('dSteps').innerHTML = benefit.redeem.map((s) => `<li>${esc(s)}</li>`).join('');
  $('dLink').href = benefit.url;
  $('dLink').textContent = `פתחו את הדף של ${provider.name}`;
  $('dStatus').textContent = '';
  $('dialog').showModal();
  return true;
}

$('dCopy').addEventListener('click', async () => {
  const { benefit, provider } = current;
  const text = [`${benefit.title} (${provider.name})`, benefit.value, benefit.terms, ...benefit.redeem.map((s, i) => `${i + 1}. ${s}`), benefit.url]
    .filter(Boolean).join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('dStatus').textContent = 'הפרטים הועתקו.';
  } catch {
    $('dStatus').textContent = 'ההעתקה נחסמה בדפדפן. אפשר לסמן את הטקסט ולהעתיק ידנית.';
  }
});

$('list').addEventListener('click', (e) => {
  const button = e.target.closest('[data-redeem]');
  if (button) openRedeem(Number(button.dataset.redeem));
});

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  profile = readProfile();
  $('reply').textContent = '';
  show();
  $('resultsTitle').focus({ preventScroll: true });
  $('results').scrollIntoView({ block: 'start' });
});

$('commandForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const command = parseCommand($('command').value);
  $('command').value = '';
  let reply = '';
  if (command.type === 'redeem') {
    if (!openRedeem(command.index - 1)) reply = `אין הטבה מספר ${command.index} ברשימה.`;
  } else if (command.type === 'filter') show(command.category);
  else if (command.type === 'show') show();
  else if (command.type === 'help') reply = HELP;
  else reply = 'אני מטפל רק בהטבות. ' + HELP;
  $('reply').textContent = reply;
});

fetch('data/private-benefits.json')
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((d) => { data = d; renderForm(); })
  .catch(() => { $('loadError').hidden = false; });
