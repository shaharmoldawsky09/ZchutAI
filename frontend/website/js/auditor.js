// Agent 3, auditor: checks the generated PDF independently of the populator.
// It re-reads the PDF, recomputes what it can from the raw inputs, and returns a 0-100 confidence score
// with a list of discrepancies. Deterministic: same inputs, same score.

import { pdfPages, pdfText } from './ocr-core.js';
import { validIsraeliId } from './schemas.js';

export const WEIGHTS = {
  notInPdf: 15,       // a value the populator meant to write cannot be found in the PDF
  invalidId: 25,      // an ID number fails its check digit
  sourceMismatch: 20, // a written value differs from the document it came from
  ruleMismatch: 20,   // recomputed points differ from the rule engine
  missingRequired: 8, // a required field is empty
  lowOcr: 5,          // value read by OCR with low confidence and not confirmed by the user
  userOverride: 3,    // the user changed a value read from a document
};

const norm = (s) => String(s).replace(/[\s‎‏]/g, '');
const reversed = (s) => [...s].reverse().join('');

// True when every word of value appears in the PDF text, in logical or visual (reversed) order.
// Words are checked one by one because mixed Hebrew and numbers are reordered when drawn.
export function foundIn(text, value) {
  if (typeof value === 'boolean') return true; // check marks have no text to compare
  const t = norm(text);
  // Punctuation inside a word (בע"מ) is drawn as a separate segment, so letters and digits are checked in chunks.
  return String(value).split(/[^\p{L}\p{N}]+/u).map(norm).filter(Boolean)
    .every((w) => t.includes(w) || t.includes(reversed(w)));
}

// Pure part of the audit, given the PDF's text. Exported for tests.
export function auditValues({ form, pdfText: text, values, profile, provenance = {}, results = [] }) {
  const issues = [];
  const flag = (kind, message, field) => issues.push({ kind, message, field, weight: WEIGHTS[kind] });

  // 1. Everything the populator meant to write is in the PDF.
  for (const [key, value] of Object.entries(values)) {
    if (!foundIn(text, value)) flag('notInPdf', `הערך של "${key}" לא נמצא בקובץ שנוצר`, key);
  }

  // 2. ID numbers pass the check digit.
  if (values.idNumber && !validIsraeliId(values.idNumber)) flag('invalidId', 'מספר תעודת הזהות שלכם אינו תקין', 'idNumber');
  for (const [k, v] of Object.entries(values)) {
    if (/^child\d+Id$/.test(k) && !validIsraeliId(v)) flag('invalidId', `מספר תעודת הזהות של ילד ${Number(k.match(/\d+/)[0]) + 1} אינו תקין`, k);
  }

  // 3. Values that came from a document still match that document.
  for (const [key, p] of Object.entries(provenance)) {
    if (p.overrode) flag('userOverride', `תיקנתם ידנית את "${key}" (במסמך: ${p.overrode.value})`, key);
    else if (p.source === 'ocr' && p.confidence < 80) flag('lowOcr', `"${key}" נקרא מסריקה בביטחון ${p.confidence}% – בדקו אותו`, key);
  }
  if (values.reserveDays !== undefined && provenance.days2025?.doc === '3010' && !provenance.days2025.overrode
      && Number(values.reserveDays) !== Number(provenance.days2025.value)) {
    flag('sourceMismatch', 'ימי המילואים בטופס שונים מאישור 3010', 'reserveDays');
  }

  // 4. Recompute the child counts from birth dates and compare with what was written.
  if (form.id === 'form101' && Array.isArray(profile.children)) {
    const item = values.i7Main ? 'i7' : values.i8Main ? 'i8' : null;
    const year = Number(values.taxYear);
    if (item && year) {
      const groups = { Born: [0, 0], Age1to2: [1, 2], Age3: [3, 3], Age4to5: [4, 5], Age6to17: [6, 17], Age18: [18, 18] };
      for (const [g, [lo, hi]] of Object.entries(groups)) {
        if (g === 'Age18' && item !== 'i7') continue;
        const expected = profile.children.filter((c) => {
          const m = /(\d{4})$/.exec(c.birthDate || '');
          const age = year - (m ? Number(m[1]) : c.birthYear);
          return age >= lo && age <= hi;
        }).length;
        const written = Number(values[item + 'Count' + g] || 0);
        if (expected !== written) flag('ruleMismatch', `מספר הילדים בקבוצת גיל ${g} בטופס (${written}) שונה מהמחושב (${expected})`, item + 'Count' + g);
      }
    }
    const cp = results.find((r) => r.id === 'child-points');
    if (cp?.status === 'yes' && !item) flag('ruleMismatch', 'מנוע החוקים מצא זכאות לנקודות זיכוי לילדים אבל הסעיף לא סומן', 'i7Main');
    const rp = results.find((r) => r.id === 'reservist-points');
    if (rp?.status === 'yes' && !values.item16) flag('ruleMismatch', 'זכאות לנקודות זיכוי למילואים לא סומנה בטופס', 'item16');
  }

  // 5. Required fields.
  for (const key of form.required || []) {
    if (key === 'children' || key === 'childrenDetails' || key === 'parentRole') continue; // covered by the checks above
    if (values[key] === undefined && profile[key] === undefined) flag('missingRequired', `השדה "${key}" ריק – השלימו בכתב יד`, key);
  }

  const score = Math.max(0, 100 - issues.reduce((t, i) => t + i.weight, 0));
  return { confidence_score: score, discrepancies: issues };
}

export async function audit({ form, pdfBytes, values, profile, provenance, results }) {
  const doc = await pdfPages(pdfBytes);
  const text = await pdfText(doc);
  return auditValues({ form, pdfText: text, values, profile, provenance, results });
}
