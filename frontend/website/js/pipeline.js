// Orchestrator: extract -> intake -> rules -> populate -> audit.
// Each stage is a separate function so the stages can be tested on their own. All of it runs in the browser.

import { evaluate } from './rules.js';
import { arnonaIncomeDiscount, parentCreditPoints, reservistCreditPoints, daycare } from './rules-family.js';
import { mergeProfile } from './schemas.js';
import { fillForm, fetchBytes } from './pdf-fill.js';
import { audit } from './auditor.js';

export const TAX_YEAR = 2026;
const known = (v) => v !== undefined && v !== null && v !== '';

export async function loadData() {
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
  const [catalog, tables, registry] = await Promise.all([
    get('data/reservist-benefits.json'), get('data/family-tables.json'), get('forms/registry.json')]);
  return { catalog, tables, registry };
}

// Stage 1 (after extraction): documents + answers -> profile with provenance.
export function buildProfile(docs, answers) {
  const { profile, provenance } = mergeProfile(docs, answers);
  if (Array.isArray(profile.children)) {
    profile.children = profile.children.map((c) => {
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(c.birthDate || '');
      return { ...c, birthYear: m ? Number(m[3]) : c.birthYear };
    });
    const ages = profile.children.map((c) => TAX_YEAR - c.birthYear).filter((a) => a >= 0 && a < 18);
    profile.youngestChildAge = ages.length ? Math.min(...ages) : 99;
  }
  return { profile, provenance };
}

const fmt = (n) => Math.round(n).toLocaleString('he-IL');
const ASSISTANCE = ['camps', 'birth-leave', 'moving', 'therapy', 'special-needs'];

// Stage 2: the deterministic engines. Returns EligibilityResult[].
export function evaluateAll(profile, { catalog, tables }, tracks) {
  const results = [];
  const src = (k) => tables.sources[k] || catalog.sources[k];

  if (tracks.includes('A')) {
    const a = evaluate(profile, catalog);
    const by = Object.fromEntries(a.results.map((r) => [r.benefit.id, r]));
    const ar = by.arnona;
    results.push({ id: 'arnona', track: 'A', title: 'הנחה בארנונה למשרתי מילואים', status: ar.status, value: ar.value,
      explanation: [ar.value?.text || '', ar.benefit.howToClaim], formId: 'arnona-reserve', source: ar.source, missing: [] });
    const rp = reservistCreditPoints(profile, tables.childPoints.pointValueYearly);
    results.push({ id: 'reservist-points', track: 'A', title: 'נקודות זיכוי ללוחמי מילואים (טופס 101, שנת המס 2026)', status: rp.status, value: rp,
      explanation: rp.points ? [`${rp.points} נקודות לפי ${profile.days2025} ימים ב-2025 – כ-₪${fmt(rp.yearly)} בשנה`] : ['נדרשים לפחות 30 ימי מילואים כלוחם ב-2025'],
      formId: 'form101', source: src('reservistPoints'), missing: rp.missing });
    for (const id of ASSISTANCE) {
      const r = by[id];
      if (!r || r.status === 'no') continue;
      const v = r.value;
      const amount = v?.high !== undefined ? (v.low === v.high ? `₪${fmt(v.high)}` : `₪${fmt(v.low)}–${fmt(v.high)}`) : v?.text || '';
      results.push({ id, track: 'A', title: r.benefit.title, status: r.status, value: v,
        explanation: [amount, r.benefit.howToClaim].filter(Boolean), formId: 'assistance-fund', source: r.source, missing: [] });
    }
  }

  if (tracks.includes('B')) {
    const ai = arnonaIncomeDiscount(profile, tables.arnonaIncome);
    results.push({ id: 'arnona-income', track: 'B', title: 'הנחה בארנונה לפי מבחן הכנסה', status: ai.status, value: ai,
      explanation: ai.status === 'yes' ? [`עד ${ai.percent}% הנחה (הכנסה עד ₪${fmt(ai.ceiling)} ל-${profile.householdSize} נפשות)`, tables.arnonaIncome.note]
        : ai.status === 'no' ? [`ההכנסה גבוהה מהתקרה (₪${fmt(ai.ceiling)} ל-${profile.householdSize} נפשות)`] : ['חסרים מספר נפשות או הכנסה'],
      formId: 'arnona-income', source: src('arnonaIncome'), missing: ai.missing });

    const cp = parentCreditPoints(profile, tables.childPoints, TAX_YEAR);
    results.push({ id: 'child-points', track: 'B', title: 'נקודות זיכוי בגין ילדים (טופס 101)', status: cp.status, value: cp,
      explanation: cp.points ? [`${cp.points} נקודות – כ-₪${fmt(cp.monthly)} בחודש (₪${fmt(cp.yearly)} בשנה)`, tables.childPoints.note] : ['אין ילדים מזכים בשנת המס'],
      formId: 'form101', source: src('childPoints'), missing: cp.missing });

    const dc = daycare(profile, tables.daycare, TAX_YEAR);
    if (dc.reason !== 'no-child-in-daycare') {
      const ex = [];
      if (dc.perCapita !== null && dc.perCapita !== undefined) ex.push(`הכנסה לנפש: ₪${fmt(dc.perCapita)}`);
      if (dc.meetsWork === false) ex.push('לא מתקיים היקף העבודה או הלימודים המינימלי');
      for (const a of dc.adjustments || []) ex.push(`הפחתת דרגה: ${a.reason}`);
      ex.push(dc.tier ? `דרגה משוערת: ${dc.tier}` : 'את הדרגה עצמה בודקים בסימולטור של משרד העבודה עם ההכנסה לנפש שחושבה');
      results.push({ id: 'daycare', track: 'B', title: 'סבסוד מעונות יום ומשפחתונים (תשפ״ז)', status: dc.status, value: dc,
        explanation: ex, formId: 'daycare', source: src('daycare'), missing: dc.missing || [] });
    }
  }
  return results;
}

// Forms worth preparing: those tied to a 'yes' or 'maybe' result.
export function formsFor(results, registry) {
  const live = new Set(results.filter((r) => r.status !== 'no').map((r) => r.formId));
  return registry.forms.filter((f) => live.has(f.id));
}

// Maps the profile and results to the form's value keys.
export function formValues(formId, p, results) {
  const by = Object.fromEntries(results.map((r) => [r.id, r]));
  if (formId !== 'form101') {
    const v = { 'שם': [p.firstName, p.lastName].filter(Boolean).join(' '), 'תעודת זהות': p.idNumber, 'כתובת': [p.street, p.city].filter(Boolean).join(', '),
      'מספר משלם / חשבון ארנונה': p.arnonaAccount };
    if (formId === 'arnona-income') Object.assign(v, { 'מספר נפשות': p.householdSize, 'הכנסה חודשית ממוצעת ברוטו': p.householdIncome,
      'שיעור הנחה צפוי': by['arnona-income']?.value?.percent ? by['arnona-income'].value.percent + '%' : undefined });
    if (formId === 'arnona-reserve') Object.assign(v, { 'ימי מילואים ב-2026': p.days2026 });
    if (formId === 'daycare') Object.assign(v, { 'הכנסה לנפש': by.daycare?.value?.perCapita, 'מספר ילדים עד 18': (p.children || []).length,
      'ילדים במסגרת': (p.children || []).filter((c) => c.inDaycare).length });
    if (formId === 'assistance-fund') Object.assign(v, { 'ימי מילואים ב-2026': p.days2026 });
    return Object.fromEntries(Object.entries(v).filter(([, x]) => known(x)));
  }

  const v = { taxYear: String(TAX_YEAR), employerName: p.employerName, idNumber: p.idNumber, firstName: p.firstName,
    lastName: p.lastName, street: p.street, city: p.city };
  if (/^9\d{8}$/.test(p.employerTaxId || '')) v.employerTaxIdTail = p.employerTaxId.slice(1);
  const kids = (p.children || []).filter((c) => TAX_YEAR - c.birthYear < 19);
  kids.slice(0, 9).forEach((c, i) => {
    Object.assign(v, { [`child${i}Name`]: c.name, [`child${i}Id`]: c.idNumber, [`child${i}BirthDate`]: c.birthDate,
      [`child${i}Custody`]: true, [`child${i}Allowance`]: p.parentRole === 'mother' });
  });
  const cp = by['child-points'];
  if (cp?.status === 'yes') {
    const item = p.parentRole === 'mother' ? 'i7' : 'i8';
    const ages = kids.map((c) => TAX_YEAR - c.birthYear);
    const groups = { Born: [0, 0], Age1to2: [1, 2], Age3: [3, 3], Age4to5: [4, 5], Age6to17: [6, 17] };
    if (item === 'i7') groups.Age18 = [18, 18];
    v[item + 'Main'] = true;
    for (const [g, [lo, hi]] of Object.entries(groups)) {
      const n = ages.filter((a) => a >= lo && a <= hi).length;
      if (n) { v[item + g] = true; v[item + 'Count' + g] = String(n); }
    }
  }
  if (by['reservist-points']?.status === 'yes') { v.item16 = true; v.reserveDays = String(p.days2025); }
  return Object.fromEntries(Object.entries(v).filter(([, x]) => known(x) && x !== false));
}

// Form 101 values as labelled text: an accessible reading of what was written into the PDF.
const FORM101_LABELS = { taxYear: 'שנת מס', employerName: 'שם המעסיק', employerTaxIdTail: 'תיק ניכויים (בלי הספרה 9 שבהתחלה)',
  idNumber: 'תעודת זהות', firstName: 'שם פרטי', lastName: 'שם משפחה', street: 'רחוב', city: 'יישוב',
  item16: 'סעיף 16 (מילואים)', reserveDays: 'ימי מילואים ב-2025', i7Main: 'סעיף 7 (ילדים)', i8Main: 'סעיף 8 (ילדים)' };
const CHILD_LABELS = { Name: 'שם', Id: 'תעודת זהות', BirthDate: 'תאריך לידה', Custody: 'בחזקתי', Allowance: 'קצבת ילדים משולמת לי' };
const AGE_LABELS = { Born: 'שנולדו השנה', Age1to2: 'בני 1–2', Age3: 'בני 3', Age4to5: 'בני 4–5', Age6to17: 'בני 6–17', Age18: 'בני 18' };

export function form101Summary(values) {
  return Object.entries(values).flatMap(([key, value]) => {
    const child = /^child(\d+)(\w+)$/.exec(key);
    const count = /^i([78])Count(\w+)$/.exec(key);
    const label = child ? `ילד ${Number(child[1]) + 1} – ${CHILD_LABELS[child[2]]}`
      : count ? `סעיף ${count[1]} – ילדים ${AGE_LABELS[count[2]]}` : FORM101_LABELS[key];
    return label ? [[label, value === true ? 'מסומן' : String(value)]] : [];
  });
}

// Stages 3 and 4: fill the official PDF, then audit it independently.
export async function populateAndAudit(form, profile, provenance, results) {
  const values = formValues(form.id, profile, results);
  const template = await fetchBytes(form.pdf);
  const draft = await fillForm(form, template, values);
  const report = await audit({ form, pdfBytes: draft.bytes, values, profile, provenance, results });
  // Second pass: the same fill, now with the audit summary on the instructions page.
  const final = await fillForm(form, template, values, { instructions: form.instructions, audit: report });
  return { bytes: final.bytes, values, audit: report };
}
