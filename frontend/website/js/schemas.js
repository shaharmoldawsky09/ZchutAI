// Data schemas for the ZchutAI pipeline. Plain objects described with JSDoc, plus strict validators.
// No DOM and no network, so everything here is unit-testable in tests.html.

/**
 * A value read from a document or typed by the user, with where it came from.
 * @typedef {{ value: any, source: 'ocr'|'pdf-text'|'user'|'derived', confidence: number, doc?: string }} Extracted
 *
 * @typedef {{ birthYear: number, inDaycare?: boolean }} Child
 *
 * The flat profile the rule engines read. Fields match rules.js where they overlap.
 * @typedef {{
 *   firstName?: string, lastName?: string, idNumber?: string, city?: string, street?: string,
 *   phone?: string,
 *   parentRole?: 'mother'|'father', maritalStatus?: 'married'|'single',
 *   children?: Child[], householdSize?: number,
 *   householdIncome?: number, parent1Income?: number, parent2Income?: number,
 *   parent1Status?: 'work'|'study'|'unemployed', parent2Status?: 'work'|'study'|'unemployed',
 *   parent1StudyHours?: number, parent2StudyHours?: number,
 *   arnonaPayer?: string, arnonaAccount?: string, arnonaArea?: number, arnonaAnnual?: number,
 *   days2026?: number, days2025?: number, priorOrder8Days?: number, tier?: string,
 *   commandRole?: string, combat?: boolean, student?: boolean, employee?: boolean,
 *   employerName?: string, employerTaxId?: string,
 * }} UserProfile
 *
 * @typedef {{ kind: '3010'|'payslip'|'form106'|'arnonaBill', fields: Object<string, Extracted>, rawText: string, confidence: number }} DocumentOCRResult
 *
 * @typedef {{ id: string, track: 'A'|'B', title: string, status: 'yes'|'no'|'maybe',
 *   value: any, explanation: string[], formId: string|null, source: object, missing: string[] }} EligibilityResult
 */

const known = (v) => v !== undefined && v !== null && v !== '';

// Field catalogue: labels, input types and limits. Used by validation and by the intake questions.
export const FIELDS = {
  firstName: { label: 'שם פרטי', type: 'text' },
  lastName: { label: 'שם משפחה', type: 'text' },
  idNumber: { label: 'מספר תעודת זהות', type: 'id' },
  city: { label: 'יישוב', type: 'text' },
  street: { label: 'כתובת (רחוב ומספר)', type: 'text' },
  phone: { label: 'טלפון', type: 'phone' },
  parentRole: { label: 'מי מקבל/ת את קצבת הילדים?', type: 'choice',
    options: [['mother', 'אני (או שאני האם)'], ['father', 'בן/בת הזוג']] },
  maritalStatus: { label: 'מצב משפחתי', type: 'choice', options: [['married', 'נשוי/אה או ידוע/ה בציבור'], ['single', 'הורה עצמאי/ת']] },
  children: { label: 'ילדים עד גיל 18 (שנת לידה)', type: 'children' },
  householdSize: { label: 'כמה נפשות גרות בדירה (כולל אתכם)?', type: 'number', min: 1, max: 20 },
  householdIncome: { label: 'הכנסה חודשית ממוצעת ברוטו של כל בני הבית ב-2025 (₪)', type: 'money', min: 0, max: 200000 },
  parent1Income: { label: 'הכנסה חודשית ברוטו שלך (₪)', type: 'money', min: 0, max: 100000 },
  parent2Income: { label: 'הכנסה חודשית ברוטו של בן/בת הזוג (₪)', type: 'money', min: 0, max: 100000 },
  parent1Status: { label: 'מה את/ה עושה כרגע?', type: 'choice', options: [['work', 'עובד/ת'], ['study', 'לומד/ת'], ['unemployed', 'מקבל/ת דמי אבטלה']] },
  parent2Status: { label: 'מה בן/בת הזוג עושה כרגע?', type: 'choice', options: [['work', 'עובד/ת'], ['study', 'לומד/ת'], ['unemployed', 'מקבל/ת דמי אבטלה']] },
  parent1StudyHours: { label: 'שעות לימוד שבועיות שלך', type: 'number', min: 0, max: 80 },
  parent2StudyHours: { label: 'שעות לימוד שבועיות של בן/בת הזוג', type: 'number', min: 0, max: 80 },
  arnonaPayer: { label: 'שם המשלם בחשבון הארנונה', type: 'text' },
  arnonaAccount: { label: 'מספר משלם / חשבון ארנונה', type: 'text' },
  arnonaArea: { label: 'שטח הנכס במ״ר (מהשובר)', type: 'number', min: 1, max: 2000 },
  days2026: { label: 'ימי מילואים ב-2026', type: 'number', min: 0, max: 366 },
  days2025: { label: 'ימי מילואים ב-2025', type: 'number', min: 0, max: 365 },
  combat: { label: 'שירתם כלוחמים?', type: 'bool' },
  commandRole: { label: 'תפקיד פיקודי', type: 'choice', options: [['none', 'אין'], ['mm', 'מ״מ / סמ״פ'], ['mp', 'מ״פ / סמג״ד'], ['magad', 'מג״ד']] },
  employerName: { label: 'שם המעסיק', type: 'text' },
  employerTaxId: { label: 'מספר תיק ניכויים של המעסיק', type: 'text' },
};

// Israeli ID check digit (Luhn variant). Pads short numbers with leading zeros.
export function validIsraeliId(id) {
  const s = String(id ?? '').replace(/\D/g, '');
  if (!s || s.length > 9 || Number(s) === 0) return false;
  const p = s.padStart(9, '0');
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(p[i]) * ((i % 2) + 1);
    if (d > 9) d -= 9;
    sum += d;
  }
  return sum % 10 === 0;
}

// Returns a list of {field, message}. An empty list means valid. Missing values are not errors.
export function validateProfile(profile) {
  const errors = [];
  for (const [field, value] of Object.entries(profile)) {
    const spec = FIELDS[field];
    if (!spec || !known(value)) continue;
    const bad = (message) => errors.push({ field, message });
    switch (spec.type) {
      case 'number': case 'money':
        if (typeof value !== 'number' || !Number.isFinite(value)) bad('צריך להיות מספר');
        else if (value < spec.min || value > spec.max) bad(`צריך להיות בין ${spec.min} ל-${spec.max}`);
        break;
      case 'id': if (!/^\d+$/.test(String(value)) || !validIsraeliId(value)) bad('מספר תעודת הזהות אינו תקין. יש להזין 9 ספרות, כולל ספרת הביקורת'); break;
      case 'phone': if (!/^0\d{1,2}-?\d{7}$/.test(String(value).replace(/\s/g, ''))) bad('מספר טלפון לא תקין. לדוגמה: 050-1234567'); break;
      case 'bool': if (typeof value !== 'boolean') bad('צריך להיות כן או לא'); break;
      case 'choice': if (!spec.options.some(([v]) => v === value)) bad('ערך לא מוכר'); break;
      case 'children': {
        const year = new Date().getFullYear();
        if (!Array.isArray(value) || value.some((c) => !Number.isInteger(c.birthYear) || c.birthYear < year - 19 || c.birthYear > year)) {
          bad('שנות לידה לא תקינות. יש להזין תאריך לידה מ-19 השנים האחרונות');
        }
        break;
      }
      case 'text': if (typeof value !== 'string') bad('צריך להיות טקסט'); break;
    }
  }
  return errors;
}

export const DOC_KINDS = {
  '3010': { label: 'אישור מילואים (3010)', fields: ['days2026', 'days2025'] },
  payslip: { label: 'תלוש שכר', fields: ['grossMonthly', 'netMonthly', 'employerName', 'idNumber'] },
  form106: { label: 'טופס 106', fields: ['grossAnnual', 'employerName', 'employerTaxId', 'idNumber'] },
  arnonaBill: { label: 'שובר ארנונה', fields: ['arnonaAccount', 'arnonaArea', 'arnonaPayer', 'arnonaAnnual'] },
};

export function validateOCRResult(r) {
  const errors = [];
  if (!DOC_KINDS[r?.kind]) errors.push('סוג מסמך לא מוכר');
  if (typeof r?.rawText !== 'string') errors.push('חסר טקסט גולמי');
  if (!(r?.confidence >= 0 && r?.confidence <= 100)) errors.push('ביטחון מחוץ לטווח');
  for (const [k, f] of Object.entries(r?.fields || {})) {
    if (!('value' in f) || !(f.confidence >= 0 && f.confidence <= 100)) errors.push('שדה לא תקין: ' + k);
  }
  return errors;
}

export function validateEligibility(r) {
  const errors = [];
  if (!r?.id || !r?.title) errors.push('חסר מזהה או כותרת');
  if (!['A', 'B'].includes(r?.track)) errors.push('מסלול לא תקין');
  if (!['yes', 'no', 'maybe'].includes(r?.status)) errors.push('סטטוס לא תקין');
  if (!Array.isArray(r?.explanation)) errors.push('חסר הסבר');
  return errors;
}

// Builds a flat profile from extracted documents and user answers. User answers win.
export function mergeProfile(docs, answers) {
  const profile = {};
  const provenance = {};
  for (const doc of docs) {
    for (const [k, f] of Object.entries(doc.fields)) {
      if (!known(f.value)) continue;
      if (provenance[k] && provenance[k].confidence >= f.confidence) continue;
      profile[k] = f.value;
      provenance[k] = { ...f, doc: doc.kind };
    }
  }
  // Payslip and 106 give the applicant's own income when no answer covers it.
  if (!known(profile.parent1Income)) {
    if (known(profile.grossMonthly)) { profile.parent1Income = profile.grossMonthly; provenance.parent1Income = { ...provenance.grossMonthly }; }
    else if (known(profile.grossAnnual)) {
      profile.parent1Income = Math.round(profile.grossAnnual / 12);
      provenance.parent1Income = { ...provenance.grossAnnual, value: profile.parent1Income, source: 'derived' };
    }
  }
  for (const [k, v] of Object.entries(answers)) {
    if (!known(v)) continue;
    const prior = provenance[k];
    profile[k] = v;
    provenance[k] = { value: v, source: 'user', confidence: 100, overrode: prior && prior.value !== v ? prior : undefined };
  }
  return { profile, provenance };
}
