import { evaluate } from './rules.js';
import { read3010 } from './ocr3010.js';

const form = document.getElementById('form');
const results = document.getElementById('results');
const status = document.getElementById('fileStatus');
const catalogPromise = fetch('data/reservist-benefits.json').then((r) => {
  if (!r.ok) throw new Error(r.status);
  return r.json();
});
catalogPromise.catch(() => document.getElementById('loadError').classList.remove('hidden'));

const TONES = {
  info: 'bg-brand-soft border-brand-line text-brand',
  ok: 'bg-money-soft border-money-line text-money-text',
  warn: 'bg-warn-soft border-warn-line text-warn-text',
};
function say(tone, text) {
  status.className = `whitespace-pre-line mt-3 rounded-xl border px-4 py-3 text-[14.5px] ${TONES[tone]}`;
  status.textContent = text;
}

document.getElementById('file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  results.classList.add('hidden');
  try {
    const r = await read3010(file, (msg) => say('info', msg));
    if (!r.periods) return say('warn', 'לא הצלחנו לזהות תקופות שירות במסמך. מלאו את הימים ידנית, או נסו תמונה ברורה יותר.');
    // Without the total column the dates may be the report's heading, so nothing is filled in.
    if (!r.fromTable) return say('warn', 'לא הצלחנו לקרוא את טבלת התקופות, ולכן לא מילאנו את הימים. מלאו אותם ידנית לפי הטופס, או העלו את קובץ ה-PDF המקורי או תמונה ברורה יותר.');
    form.days2026.value = r.days2026;
    form.days2025.value = r.days2025;
    // Order type is not detected, so prior days are suggested in the message and not filled in.
    say('ok', `זוהו ${r.periods} תקופות שירות: ${r.days2026} ימים ב-2026 ו-${r.days2025} ימים ב-2025. בדקו ותקנו למטה לפני החישוב.` +
      (r.priorDays ? ` בין 7.10.23 ל-31.12.25 זוהו ${r.priorDays} ימים; הזינו בשדה צו 8 רק את אלה שהיו בצו 8.` : '') +
      '\nהתקופות שנקראו:\n' + r.ranges.map((p) => `מ-${p.from} עד ${p.to}: ${p.days === 1 ? 'יום אחד' : `${p.days} ימים`}`).join('\n'));
  } catch (err) {
    console.error(err);
    say('warn', err.message === 'too-large' ? 'הקובץ גדול מדי (עד 15MB).' : 'קריאת הקובץ נכשלה. אפשר למלא את הפרטים ידנית.');
  } finally {
    e.target.value = '';
  }
});

function readProfile() {
  const profile = {};
  for (const el of form.querySelectorAll('[name]')) {
    if (el.value === '') continue;
    if (el.type === 'number' || el.name === 'youngestChildAge') profile[el.name] = Number(el.value);
    else if (el.hasAttribute('data-bool')) profile[el.name] = el.value === 'yes';
    else profile[el.name] = el.value;
  }
  return profile;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nis = (n) => '₪' + Math.round(n).toLocaleString('he-IL');
const range = (low, high) => (low === high ? nis(low) : `<span dir="ltr">${nis(low)} – ${nis(high)}</span>`);

function valueHtml(v) {
  if (!v) return '';
  if (v.text) return esc(v.text);
  if (v.percentHigh !== undefined) {
    const pct = v.percentLow === v.percentHigh ? `${v.percentHigh}%` : `<span dir="ltr">${v.percentLow}%–${v.percentHigh}%</span>`;
    return `${pct} ${esc(v.of)}`;
  }
  if (v.high === 0) return 'תלוי בימים הבאים';
  if (v.low === 0) return `עד ${nis(v.high)}`;
  return range(v.low, v.high) + (v.points ? ` <span class="text-[13px] font-medium">(${v.points} נקודות)</span>` : '');
}

function card({ benefit, source, status: s, conditions, value }) {
  const badge = s === 'yes'
    ? '<span class="rounded-full bg-money-soft border border-money-line text-money-text text-[12px] font-medium px-2.5 py-1 whitespace-nowrap">זכאות לפי הנתונים</span>'
    : '<span class="rounded-full bg-warn-soft border border-warn-line text-warn-text text-[12px] font-medium px-2.5 py-1 whitespace-nowrap">חסר מידע</span>';
  const list = conditions.map((c) => `<li><span aria-hidden="true">${c.result ? '✓' : '？'}</span> <b class="font-medium">${c.result ? 'מתקיים' : 'חסר מידע'}:</b> ${esc(c.label)}</li>`).join('');
  return `<article class="rounded-[20px] bg-white border border-line shadow-l1 p-5">
    <div class="flex items-start justify-between gap-3"><h3 class="font-bold text-[17px]">${esc(benefit.title)}</h3>${badge}</div>
    <p class="text-[13px] text-ink-faint">${esc(benefit.category)} · ${esc(source.authority)}</p>
    <p class="num mt-3 text-2xl font-bold ${s === 'yes' ? 'text-money' : 'text-ink'}">${valueHtml(value)}</p>
    <ul class="mt-3 text-[14px] text-ink-muted space-y-1">${list}</ul>
    <p class="mt-3 text-[14px]"><b class="font-semibold">איך מממשים:</b> ${esc(benefit.howToClaim)}</p>
    ${benefit.note ? `<p class="mt-2 text-[13px] text-warn-text">${esc(benefit.note)}</p>` : ''}
    <a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-[13.5px] font-medium text-brand underline">${source.type === 'official' ? 'מקור רשמי' : 'מקור משני – כדאי לאמת'}</a>
  </article>`;
}

// The browser announces its own message; also mark the field so screen readers know it is wrong.
form.addEventListener('invalid', (e) => e.target.setAttribute('aria-invalid', 'true'), true);
form.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!form.reportValidity()) return;
  const catalog = await catalogPromise;
  const { results: all, total } = evaluate(readProfile(), catalog);
  const yes = all.filter((r) => r.status === 'yes');
  const maybe = all.filter((r) => r.status === 'maybe');
  const updated = catalog.updated.split('-').reverse().join('.');

  results.innerHTML = `
    <div class="rounded-3xl bg-white border border-money-line shadow-glow p-6">
      <h2 id="resultsTitle" tabindex="-1" class="text-[14px] text-ink-muted">הערכה למענקים ולהטבות שאפשר לכמת: <span class="sr-only">${nis(total.low)} עד ${nis(total.high)}. ${yes.length} זכאויות, ${maybe.length} עם מידע חסר.</span></h2>
      <p class="num mt-1 text-4xl font-bold text-money">${range(total.low, total.high)}</p>
      <p class="mt-2 text-[13px] text-ink-faint">לא כולל תגמול ביטוח לאומי, החזרי הוצאות, ארנונה ופריטים עם "חסר מידע". המענקים של 2026 מותנים, לפי צה״ל, באישור חוק התקציב. זו הערכה ולא התחייבות.</p>
    </div>
    <h2 class="mt-8 text-2xl font-bold">לפי מה שמילאתם (${yes.length})</h2>
    <div class="mt-4 space-y-4">${yes.map(card).join('') || '<p class="text-ink-muted">לא נמצאו זכאויות לפי הנתונים שהוזנו.</p>'}</div>
    ${maybe.length ? `<h2 class="mt-8 text-2xl font-bold">אולי מגיע לכם (${maybe.length})</h2>
      <p class="mt-1 text-[14.5px] text-ink-muted">השלימו את הפרטים המסומנים "חסר מידע" וחשבו שוב.</p>
      <div class="mt-4 space-y-4">${maybe.map(card).join('')}</div>` : ''}
    <div class="mt-8 rounded-3xl bg-brand text-white p-6 text-center">
      <p class="text-xl font-bold">ZchutAI תמלא בשבילכם את הטפסים</p>
      <a href="index.html#join" class="mt-4 inline-flex items-center h-[52px] px-7 rounded-xl bg-white text-brand font-semibold">הצטרפו לרשימת ההמתנה</a>
    </div>
    <p class="mt-6 text-[12.5px] text-ink-faint">הרשימה עודכנה ב-${updated} ואינה כוללת את כל ההטבות הקיימות (למשל הטבות של רשויות, בנקים וגופים פרטיים). <a href="benefits.html" class="text-brand underline">להטבות מחברות פרטיות</a>. זה אינו ייעוץ משפטי; הזכאות נקבעת על ידי הגוף המוסמך.</p>`;
  results.classList.remove('hidden');
  results.scrollIntoView({ block: 'start' });
  document.getElementById('resultsTitle').focus({ preventScroll: true });
});
