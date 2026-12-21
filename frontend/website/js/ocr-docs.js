// Agent 1, extraction: turns document text into typed fields with a confidence per field.
// The parsers are pure (text in, fields out) so they can be tested without OCR.
// Hebrew PDFs and OCR output can put a label before or after its number, so each parser
// looks for the label on a line and takes a number from the same line.

import { readText } from './ocr-core.js';
import { parse3010 } from './ocr3010.js';
import { validIsraeliId } from './schemas.js';

const NUM = /(?<![\d.,])\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?(?![\d,])|(?<![\d.,])\d+(?:\.\d{1,2})?(?![\d,])/g;
const toNumber = (s) => Number(s.replace(/,/g, ''));

function numbersOn(line) {
  return [...line.matchAll(NUM)].map((m) => toNumber(m[0]));
}

// First line matching any label; returns the numbers on it that pass the filter.
function findNumber(lines, labels, { min = 0, max = Infinity, pick = 'max' } = {}) {
  for (const line of lines) {
    if (!labels.some((l) => (l instanceof RegExp ? l.test(line) : line.includes(l)))) continue;
    const nums = numbersOn(line).filter((n) => n >= min && n <= max);
    if (nums.length) return pick === 'max' ? Math.max(...nums) : nums[0];
  }
  return null;
}

function findText(lines, labels) {
  for (const line of lines) {
    for (const l of labels) {
      const i = line.indexOf(l);
      if (i === -1) continue;
      const rest = line.slice(i + l.length).replace(/^[\s:–-]+/, '').trim();
      const words = rest.split(/\s{2,}|\t/)[0].trim();
      if (words && !/^\d+$/.test(words)) return words.slice(0, 60);
    }
  }
  return null;
}

function findId(text) {
  for (const m of text.matchAll(/(?<!\d)\d{8,9}(?!\d)/g)) if (validIsraeliId(m[0])) return m[0].padStart(9, '0');
  return null;
}

// Each found field gets the document's confidence, slightly reduced because the label match is heuristic.
function field(value, docConfidence, source) {
  return value === null || value === undefined ? undefined
    : { value, source, confidence: Math.round(Math.min(100, docConfidence) * 0.95) };
}

function pack(kind, raw, text, confidence, source) {
  const fields = {};
  for (const [k, v] of Object.entries(raw)) {
    const f = field(v, confidence, source);
    if (f) fields[k] = f;
  }
  return { kind, fields, rawText: text, confidence: Math.round(confidence) };
}

export function parsePayslip(text, confidence = 100, source = 'pdf-text') {
  const lines = text.split('\n');
  return pack('payslip', {
    grossMonthly: findNumber(lines, ['סה"כ ברוטו', 'סה״כ ברוטו', 'שכר ברוטו', 'ברוטו לתשלום', 'ברוטו'], { min: 500, max: 150000 }),
    netMonthly: findNumber(lines, ['נטו לתשלום', 'שכר נטו', 'נטו'], { min: 100, max: 150000 }),
    employerName: findText(lines, ['שם המעסיק', 'שם מעסיק', 'מעסיק:']),
    idNumber: findId(text),
  }, text, confidence, source);
}

export function parse106(text, confidence = 100, source = 'pdf-text') {
  const lines = text.split('\n');
  return pack('form106', {
    // Box 158/172 is taxable salary for the year.
    grossAnnual: findNumber(lines, [/(?<!\d)(158|172)(?!\d)/, 'הכנסה חייבת', 'שכר עבודה', 'סה"כ הכנסה', 'סה״כ הכנסה'], { min: 5000, max: 3000000 }),
    employerName: findText(lines, ['שם המעביד', 'שם המעסיק', 'מעביד:']),
    employerTaxId: (() => {
      for (const line of lines) {
        if (!/תיק ניכויים/.test(line)) continue;
        const m = line.match(/(?<!\d)9\d{8}(?!\d)/);
        if (m) return m[0];
      }
      return null;
    })(),
    idNumber: findId(text),
  }, text, confidence, source);
}

export function parseArnonaBill(text, confidence = 100, source = 'pdf-text') {
  const lines = text.split('\n');
  const account = (() => {
    for (const line of lines) {
      if (!/(מספר|מס'|מס׳)\s*(משלם|חשבון|נכס)/.test(line)) continue;
      const m = line.match(/(?<!\d)\d{5,12}(?!\d)/);
      if (m) return m[0];
    }
    return null;
  })();
  return pack('arnonaBill', {
    arnonaAccount: account,
    arnonaArea: findNumber(lines, ['שטח', 'מ"ר', 'מ״ר', 'מטר'], { min: 10, max: 2000, pick: 'first' }),
    arnonaPayer: findText(lines, ['שם המשלם', 'שם משלם', 'לכבוד']),
    arnonaAnnual: findNumber(lines, ['סה"כ לשנה', 'סה״כ לשנה', 'חיוב שנתי'], { min: 100, max: 200000 }),
  }, text, confidence, source);
}

function from3010(text, confidence, source) {
  const r = parse3010(text);
  if (!r.fromTable) return { kind: '3010', fields: {}, rawText: text, confidence: Math.round(confidence) };
  return pack('3010', { days2026: r.days2026, days2025: r.days2025 }, text, confidence, source);
}

const PARSERS = { '3010': from3010, payslip: parsePayslip, form106: parse106, arnonaBill: parseArnonaBill };

// Reads a file in the browser and parses it as the given kind. Names need the Hebrew model; 3010 needs digits only.
export async function readDocument(kind, file, onProgress) {
  const langs = kind === '3010' ? ['eng'] : ['heb', 'eng'];
  const { text, confidence } = await readText(file, onProgress, langs);
  return PARSERS[kind](text, confidence, confidence === 100 ? 'pdf-text' : 'ocr');
}
