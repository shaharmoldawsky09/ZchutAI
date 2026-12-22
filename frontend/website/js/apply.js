// The apply.html wizard: tracks -> documents -> questions -> eligibility and forms.
import { loadData, buildProfile, evaluateAll, formsFor, formValues, populateAndAudit, form101Summary, TAX_YEAR } from './pipeline.js';
import { readDocument } from './ocr-docs.js';
import { missingFields, coerceAnswer, childMissingBirthDate } from './intake.js';
import { DOC_KINDS, FIELDS, validateProfile } from './schemas.js';
import * as vault from './vault.js';
import { session, tracksFor } from './session.js';
import { reduceMotion } from './a11y.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('he-IL');

const state = { tracks: ['A', 'B'], docs: {}, answers: {}, asked: new Set(), profile: {}, provenance: {}, results: [], forms: [], vault: null };
let data;
const dataReady = loadData().then((d) => { data = d; }).catch(() => alert('טעינת הנתונים נכשלה. רעננו את הדף.'));

// ---------- Signed-in user ----------
// Preselects the tracks and suggests the first name. Nothing from this page is sent back.
let accountName = '';
let tracksTouched = false;
const trackBoxes = () => [...document.querySelectorAll('input[name=track]')];
trackBoxes().forEach((i) => i.addEventListener('change', () => { tracksTouched = true; }));
session.then(({ user }) => {
  if (!user) return;
  accountName = user.name;
  const tracks = tracksFor(user.segment);
  // The user's own choice on this page, or the vault's, comes first.
  if (!tracks || tracks.length === trackBoxes().length || tracksTouched || state.vault) return;
  trackBoxes().forEach((i) => { i.checked = tracks.includes(i.value); });
  $('#trackNote').hidden = false;
});

// ---------- Steps ----------
function go(step) {
  document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== String(step); });
  document.querySelectorAll('#steps [data-step]').forEach((li) => {
    const n = Number(li.dataset.step);
    li.className = `flex-1 border-t-4 pt-1.5 ${n < step ? 'border-money text-money-strong' : n === step ? 'border-brand text-brand' : 'border-line text-ink-faint'}`;
    // The current and finished steps are also marked without color.
    if (n === step) { li.setAttribute('aria-current', 'step'); li.className += ' font-extrabold underline underline-offset-4'; } else li.removeAttribute('aria-current');
    if (n < step) li.className += " after:content-['_✓']";
  });
  const h = $(`[data-panel="${step}"] h2`);
  h?.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
}
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => {
  $('#qErrors').classList.add('hidden');
  go(Number(b.dataset.back));
}));

$('#toDocs').addEventListener('click', () => {
  state.tracks = [...document.querySelectorAll('input[name=track]:checked')].map((i) => i.value);
  $('#trackError').classList.toggle('hidden', state.tracks.length > 0);
  if (!state.tracks.length) return $('input[name=track]').focus();
  renderDocs();
  go(2);
});

// ---------- Documents ----------
const DOCS_BY_TRACK = { A: ['3010', 'arnonaBill'], B: ['payslip', 'form106', 'arnonaBill'] };

function renderDocs() {
  const kinds = [...new Set(state.tracks.flatMap((t) => DOCS_BY_TRACK[t]))];
  $('#docList').innerHTML = kinds.map((k) => `
    <div class="rounded-2xl border border-line p-4" data-doc="${k}">
      <div class="flex items-center justify-between gap-3">
        <b>${esc(DOC_KINDS[k].label)}</b>
        <label class="btn btn-ghost !h-10 !px-4 cursor-pointer text-[14px] flex items-center focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-brand">בחרו קובץ
          <input type="file" accept="application/pdf,image/*" class="sr-only" aria-label="${esc(DOC_KINDS[k].label)}"></label>
      </div>
      <div class="doc-status mt-2 text-[14px] text-ink-muted" role="status" aria-live="polite">${docSummary(k)}</div>
    </div>`).join('');
  $('#docList').querySelectorAll('input[type=file]').forEach((input) => input.addEventListener('change', onFile));
}

function docSummary(kind) {
  const d = state.docs[kind];
  if (!d) return 'לא הועלה';
  const fields = Object.entries(d.fields);
  if (!fields.length) return '<span class="text-warn-text">לא זיהינו נתונים במסמך. נשאל עליהם בשלב הבא.</span>';
  return '<span class="text-money-text">זוהו:</span> ' + fields.map(([k, f]) =>
    `${esc(FIELDS[k]?.label || LABELS[k] || k)}: <b class="num">${esc(f.value)}</b>${f.confidence < 80 ? ' <span class="text-warn-text">(לבדיקה)</span>' : ''}`).join(' · ');
}
const LABELS = { grossMonthly: 'ברוטו חודשי', netMonthly: 'נטו', grossAnnual: 'הכנסה שנתית', arnonaAnnual: 'חיוב שנתי' };

async function onFile(e) {
  const box = e.target.closest('[data-doc]');
  const kind = box.dataset.doc;
  const file = e.target.files[0];
  const status = $('.doc-status', box);
  if (!file) return;
  try {
    state.docs[kind] = await readDocument(kind, file, (msg) => { status.textContent = msg; });
    status.innerHTML = docSummary(kind);
    saveToVault();
  } catch (err) {
    console.error(err);
    status.innerHTML = `<span class="text-red-700">${err.message === 'too-large' ? 'הקובץ גדול מדי (עד 15MB).' : 'קריאת הקובץ נכשלה. נשאל על הפרטים בשלב הבא.'}</span>`;
  } finally {
    e.target.value = '';
  }
}

// ---------- Questions ----------
function rebuild() {
  const built = buildProfile(Object.values(state.docs), state.answers);
  state.profile = built.profile;
  state.provenance = built.provenance;
  state.results = evaluateAll(state.profile, data, state.tracks);
  state.forms = formsFor(state.results, data.registry);
}

function openQuestions() {
  rebuild();
  return missingFields(state.profile, state.tracks, state.forms).filter((q) => !state.asked.has(q.key));
}

$('#toQuestions').addEventListener('click', async () => {
  await dataReady;
  const qs = openQuestions();
  if (!qs.length) return showResults();
  renderQuestions(qs);
  go(3);
});

function inputFor(q) {
  const id = 'q_' + q.key;
  const v = state.profile[q.key] ?? (q.key === 'firstName' ? accountName : undefined);
  const label = `<span class="block text-[14px] font-semibold mb-1.5">${esc(q.label)}</span>`;
  if (q.type === 'choice' || q.type === 'bool') {
    const opts = q.type === 'bool' ? [['yes', 'כן'], ['no', 'לא']] : q.options;
    const cur = q.type === 'bool' ? (v === true ? 'yes' : v === false ? 'no' : '') : v ?? '';
    return `<label for="${id}">${label}<select id="${id}" name="${q.key}" class="field">
      <option value="">בחרו</option>${opts.map(([val, text]) => `<option value="${val}" ${val === cur ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
  }
  if (q.type === 'children' || q.type === 'childrenDetails') return childrenWidget(q);
  const type = ['number', 'money'].includes(q.type) ? 'text' : 'text';
  const mode = ['number', 'money', 'id', 'phone'].includes(q.type) ? 'inputmode="numeric"' : '';
  const ac = { firstName: 'given-name', lastName: 'family-name', street: 'street-address', city: 'address-level2', phone: 'tel' }[q.key] || 'off';
  return `<label for="${id}">${label}<input id="${id}" name="${q.key}" type="${type}" ${mode} autocomplete="${ac}" class="field num" value="${esc(v ?? '')}"></label>`;
}

function childRow(c = {}) {
  const iso = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c.birthDate || '');
  return `<fieldset class="child grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-end rounded-xl bg-fill p-3">
    <legend class="sr-only">ילד/ה</legend>
    <label class="text-[13px] font-semibold">תאריך לידה<input type="date" class="field !h-11 c-birth" value="${iso ? `${iso[3]}-${iso[2]}-${iso[1]}` : ''}" max="${TAX_YEAR}-12-31"></label>
    <label class="text-[13px] font-semibold">שם פרטי<input type="text" class="field !h-11 c-name" value="${esc(c.name || '')}"></label>
    <label class="text-[13px] font-semibold">ת״ז<input type="text" inputmode="numeric" class="field !h-11 num c-id" value="${esc(c.idNumber || '')}"></label>
    <div class="flex items-center gap-3 col-span-2 sm:col-span-1 pb-2">
      <label class="text-[13px] flex items-center gap-1.5"><input type="checkbox" class="c-daycare h-4 w-4" ${c.inDaycare ? 'checked' : ''}>במעון/משפחתון</label>
      <button type="button" class="c-remove text-[13px] text-red-700 underline">הסרה</button>
    </div>
  </fieldset>`;
}

function childrenWidget(q) {
  const kids = state.profile.children || [];
  return `<div class="sm:col-span-2" data-children>
    <span class="block text-[14px] font-semibold mb-1.5">${esc(q.label)}</span>
    <p class="text-[13px] text-ink-muted mb-2">ילדים עד גיל 18. שם ות״ז נדרשים רק לטופס 101.</p>
    <div class="grid gap-2 rows">${kids.map(childRow).join('')}</div>
    <div class="mt-2 flex gap-2">
      <button type="button" class="add-child btn btn-ghost !h-10 text-[14px]">+ הוספת ילד/ה</button>
      <button type="button" class="no-children btn btn-ghost !h-10 text-[14px]">אין ילדים עד 18</button>
    </div>
  </div>`;
}

function renderQuestions(qs) {
  // The two children questions share one widget.
  const list = qs.some((q) => q.key === 'children') ? qs.filter((q) => q.key !== 'childrenDetails') : qs;
  $('#qForm').innerHTML = list.map(inputFor).join('');
  $('#qForm').dataset.keys = qs.map((q) => q.key).join(',');
  const wrap = $('[data-children]');
  if (wrap) {
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('.add-child')) $('.rows', wrap).insertAdjacentHTML('beforeend', childRow());
      if (e.target.closest('.c-remove')) e.target.closest('.child').remove();
      if (e.target.closest('.no-children')) { $('.rows', wrap).innerHTML = ''; wrap.dataset.none = '1'; }
    });
    if (!$('.rows', wrap).children.length) $('.rows', wrap).insertAdjacentHTML('beforeend', childRow());
  }
  $('#qErrors').classList.add('hidden');
}

function childRows(wrap) {
  return [...wrap.querySelectorAll('.child')].map((row) => {
    const birth = $('.c-birth', row);
    const [y, m, day] = birth.value.split('-'); // yyyy-mm-dd
    return { birthDate: birth.value ? `${day}/${m}/${y}` : undefined, birthYear: birth.value ? Number(y) : undefined,
      partialDate: birth.validity.badInput, name: $('.c-name', row).value.trim() || undefined,
      idNumber: $('.c-id', row).value.replace(/\D/g, '') || undefined, inDaycare: $('.c-daycare', row).checked };
  });
}

function readChildren(wrap) {
  const rows = childRows(wrap).filter((c) => c.birthDate).map(({ partialDate, ...c }) => c);
  return rows.length || wrap.dataset.none ? rows : undefined;
}

// Points each wrong field at the error message and moves focus to the first one.
function markInvalid(fields) {
  const form = $('#qForm');
  form.querySelectorAll('[aria-invalid]').forEach((el) => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
  const bad = fields.map((k) => (k === 'children'
    ? [...form.querySelectorAll('.child')].find((row) => !$('.c-birth', row).value)?.querySelector('.c-birth')
    : form.elements[k])).filter(Boolean);
  bad.forEach((el) => { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'qErrors'); });
  bad[0]?.focus();
}

$('#toResults').addEventListener('click', () => {
  const keys = ($('#qForm').dataset.keys || '').split(',').filter(Boolean);
  const next = { ...state.answers };
  let childError = false;
  for (const key of keys) {
    if (key === 'children' || key === 'childrenDetails') {
      const wrap = $('[data-children]');
      if (wrap) {
        childError = childRows(wrap).some(childMissingBirthDate);
        next.children = readChildren(wrap);
      }
      continue;
    }
    const el = $('#qForm').elements[key];
    if (el) next[key] = coerceAnswer(key, el.value);
  }
  const errors = validateProfile(next);
  if (childError) errors.push({ field: 'children', message: 'חסר תאריך לידה לאחד הילדים. מלאו אותו או הסירו את השורה' });
  if (errors.length) {
    $('#qErrors').textContent = errors.map((e) => `${FIELDS[e.field]?.label || e.field}: ${e.message}`).join(' · ');
    $('#qErrors').classList.remove('hidden');
    markInvalid(errors.map((e) => e.field));
    return;
  }
  $('#qErrors').classList.add('hidden');
  state.answers = next;
  keys.forEach((k) => state.asked.add(k));
  saveToVault();
  const more = openQuestions();
  if (more.length) { renderQuestions(more); $('#qIntro').textContent = 'עוד כמה פרטים שנדרשים לפי התשובות שלכם:'; go(3); return; }
  showResults();
});

// ---------- Results ----------
const STATUS = {
  yes: ['זכאות', 'bg-money-soft text-money-text border-money-line'],
  maybe: ['חסר מידע', 'bg-warn-soft text-warn-text border-warn-line'],
  no: ['לא זכאי/ת', 'bg-fill text-ink-muted border-line'],
};

function showResults() {
  rebuild();
  const yes = state.results.filter((r) => r.status === 'yes').length;
  $('#resultsSummary').textContent = `נמצאו ${yes} זכאויות ודאיות ו-${state.results.filter((r) => r.status === 'maybe').length} שחסר להן מידע, ו-${state.forms.length} טפסים להכנה.`;
  $('#resultList').innerHTML = state.results.map((r) => {
    const [label, cls] = STATUS[r.status];
    const src = r.source ? `<a href="${esc(r.source.url)}" target="_blank" rel="noopener" class="text-brand underline">${esc(r.source.authority)}</a>${r.source.type === 'secondary' ? ' (מקור משני)' : ''}` : '';
    return `<article class="rounded-2xl bg-white border border-line shadow-l1 p-4">
      <div class="flex items-start justify-between gap-3"><h3 class="font-bold">${esc(r.title)}</h3>
        <span class="shrink-0 rounded-full border px-2.5 py-0.5 text-[12.5px] font-semibold ${cls}">${label}</span></div>
      <ul class="mt-2 text-[14px] text-ink-2 space-y-1">${r.explanation.filter(Boolean).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
      ${src ? `<p class="mt-2 text-[12.5px] text-ink-muted">מקור: ${src}</p>` : ''}
    </article>`;
  }).join('') || '<p class="text-ink-muted">לא נמצאו זכאויות במסלולים שבחרתם.</p>';
  $('#formList').innerHTML = state.forms.map(formCard).join('') || '<p class="text-ink-muted">אין טפסים להכנה.</p>';
  $('#formList').querySelectorAll('[data-make]').forEach((b) => b.addEventListener('click', () => makePdf(b.dataset.make)));
  $('#formList').querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'הועתק'; setTimeout(() => { b.textContent = 'העתקה'; }, 1500);
  }));
  go(4);
  $('#resultsTitle').focus({ preventScroll: true });
}

function formCard(f) {
  const steps = `<ol class="mt-3 list-decimal pr-5 text-[14px] space-y-1">${f.instructions.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
  if (f.kind === 'pdf') {
    return `<article class="rounded-2xl bg-white border-2 border-brand-line shadow-l1 p-4" id="form-${f.id}">
      <h3 class="font-bold">${esc(f.title)}</h3>
      <p class="text-[13px] text-ink-muted">${esc(f.authority)} · הטופס הרשמי ממולא</p>
      <button data-make="${f.id}" class="btn btn-primary mt-3 w-full sm:w-auto">הפיקו את הטופס</button>
      <div class="out mt-3" role="status" aria-live="polite"></div>
      ${steps}</article>`;
  }
  const values = formValues(f.id, state.profile, state.results);
  return `<article class="rounded-2xl bg-white border border-line shadow-l1 p-4">
    <h3 class="font-bold">${esc(f.title)}</h3>
    <p class="text-[13px] text-ink-muted">${esc(f.authority)} · מוגש בטופס מקוון רשמי – הערכים מוכנים להעתקה</p>
    <dl class="mt-3 divide-y divide-line text-[14px]">${Object.entries(values).map(([k, v]) => `
      <div class="flex items-center justify-between gap-3 py-2"><dt class="text-ink-muted">${esc(k)}</dt>
        <dd class="flex items-center gap-2"><b class="num">${esc(typeof v === 'number' ? fmt(v) : v)}</b>
        <button type="button" data-copy="${esc(v)}" class="text-[12.5px] text-brand underline">העתקה</button></dd></div>`).join('')}</dl>
    <a href="${esc(f.officialUrl)}" target="_blank" rel="noopener" class="btn btn-ghost mt-3 inline-flex items-center">לטופס הרשמי</a>
    ${steps}</article>`;
}

async function makePdf(id) {
  const form = data.registry.forms.find((f) => f.id === id);
  const card = $(`#form-${id}`);
  const out = $('.out', card);
  const btn = $('[data-make]', card);
  btn.disabled = true;
  out.innerHTML = '<p class="text-[14px] text-ink-muted">ממלאים את הטופס ומריצים בדיקה כפולה…</p>';
  try {
    const { bytes, audit, values } = await populateAndAudit(form, state.profile, state.provenance, state.results);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const s = audit.confidence_score;
    const tone = s >= 90 ? 'bg-money-soft border-money-line text-money-text' : s >= 70 ? 'bg-warn-soft border-warn-line text-warn-text' : 'bg-red-50 border-red-200 text-red-800';
    out.innerHTML = `<div class="rounded-xl border px-4 py-3 ${tone}">
        <p class="font-bold">ציון ביטחון: <span class="num">${s}%</span></p>
        ${audit.discrepancies.length ? `<ul class="mt-1 text-[14px] list-disc pr-5">${audit.discrepancies.map((d) => `<li>${esc(d.message)}</li>`).join('')}</ul>` : '<p class="text-[14px]">הבודק לא מצא אי-התאמות.</p>'}
      </div>
      <a href="${url}" download="ZchutAI-${id}-${TAX_YEAR}.pdf" class="btn btn-primary mt-3 inline-flex items-center">הורדת הטופס (PDF)</a>
      <details class="mt-3 text-[14px]"><summary class="cursor-pointer text-brand underline">מה נכתב בטופס (גרסת טקסט)</summary>
        <dl class="mt-2 divide-y divide-line">${form101Summary(values).map(([k, v]) => `<div class="flex justify-between gap-3 py-1.5"><dt class="text-ink-muted">${esc(k)}</dt><dd class="font-semibold">${esc(v)}</dd></div>`).join('')}</dl>
      </details>`;
    if (state.vault) await state.vault.put('pdf:' + id, bytes);
  } catch (err) {
    console.error(err);
    out.innerHTML = '<p class="text-[14px] text-red-700">הפקת הטופס נכשלה. בדקו את החיבור לאינטרנט (הספריות נטענות מרשת) ונסו שוב.</p>';
  } finally {
    btn.disabled = false;
  }
}

// ---------- Vault ----------
async function saveToVault() {
  if (!state.vault) return;
  await state.vault.put('session', { tracks: state.tracks, answers: state.answers, docs: state.docs });
}

async function loadFromVault() {
  const s = await state.vault.get('session');
  if (!s) return;
  Object.assign(state, { tracks: s.tracks || state.tracks, answers: s.answers || {}, docs: s.docs || {} });
  document.querySelectorAll('input[name=track]').forEach((i) => { i.checked = state.tracks.includes(i.value); });
}

async function renderVault(message) {
  const actions = $('#vaultActions');
  const status = $('#vaultStatus');
  if (state.vault) {
    status.textContent = message || 'הכספת פתוחה. התשובות, המסמכים שנקראו והטפסים נשמרים מוצפנים במכשיר הזה.';
    actions.innerHTML = '<button type="button" id="vLock" class="btn btn-ghost !h-10 text-[14px]">נעילה</button><button type="button" id="vDelete" class="btn btn-ghost !h-10 text-[14px] text-red-700">מחיקת הכספת</button>';
    $('#vLock').onclick = () => { state.vault = null; renderVault('הכספת ננעלה.'); };
    $('#vDelete').onclick = async () => {
      if (!confirm('למחוק את הכספת וכל מה שנשמר בה? אי אפשר לשחזר.')) return;
      await vault.deleteVault(); state.vault = null; renderVault('הכספת נמחקה.');
    };
    return;
  }
  const exists = await vault.vaultExists();
  const bio = await vault.biometricSupported();
  if (message) status.textContent = message;
  if (exists) {
    const method = await vault.vaultMethod();
    actions.innerHTML = method === 'biometric'
      ? '<button type="button" id="vOpen" class="btn btn-primary !h-auto min-h-10 py-2 text-[14px]">פתיחה עם Face ID / טביעת אצבע / סיסמת המכשיר</button>'
      : '<input id="vPass" type="password" autocomplete="current-password" placeholder="סיסמת הכספת" class="field !h-10 max-w-[220px]" aria-label="סיסמת הכספת"><button type="button" id="vOpen" class="btn btn-primary !h-10 text-[14px]">פתיחה</button>';
    $('#vOpen').onclick = async () => {
      try {
        state.vault = await vault.unlockVault($('#vPass')?.value);
        await loadFromVault();
        renderVault('הכספת נפתחה והתשובות הקודמות נטענו.');
      } catch (e) { status.textContent = e.message === 'wrong-key' ? 'הסיסמה שגויה.' : 'הפתיחה נכשלה.'; }
    };
    return;
  }
  actions.innerHTML = (bio ? '<button type="button" id="vBio" class="btn btn-primary !h-auto min-h-10 py-2 text-[14px]">יצירה עם Face ID / טביעת אצבע / סיסמת המכשיר</button>' : '')
    + '<input id="vNewPass" type="password" autocomplete="new-password" placeholder="סיסמה (8 תווים ומעלה)" class="field !h-10 max-w-[220px]" aria-label="סיסמה לכספת"><button type="button" id="vPassBtn" class="btn btn-ghost !h-10 text-[14px]">יצירה עם סיסמה נפרדת</button>';
  const create = async (method) => {
    try {
      state.vault = await vault.createVault(method, $('#vNewPass').value);
      await saveToVault();
      renderVault();
    } catch (e) {
      status.textContent = e.message === 'weak-passphrase' ? 'הסיסמה צריכה להיות באורך 8 תווים לפחות.'
        : e.message === 'prf-unsupported' ? 'הדפדפן לא תומך בהצפנה ביומטרית. אפשר ליצור כספת עם סיסמה.' : 'יצירת הכספת נכשלה.';
    }
  };
  $('#vBio')?.addEventListener('click', () => create('biometric'));
  $('#vPassBtn').onclick = () => create('passphrase');
}

renderVault().catch(() => { $('#vault').hidden = true; });
go(1);
