// Agent 2, form populator: writes values onto official PDF forms in the browser with pdf-lib.
// Official forms here have no AcroForm fields, so values are drawn at coordinates from forms/registry.json
// (PDF points, origin bottom-left). pdf-lib draws glyphs left to right, so Hebrew is reordered visually first.

import { loadScript } from './ocr-core.js';

const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
const FONTKIT = 'https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js';
const FONT = 'https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-hebrew@5.1.0/files/noto-sans-hebrew-';

export const DISCLAIMER = 'ZchutAI הוא כלי עזר להגשה עצמית ואינו מהווה ייצוג משפטי או ייעוץ מס. יש לבדוק את כל הפרטים לפני החתימה וההגשה.';

const RTL_CHAR = /[֐-׿יִ-ﭏ]/;
const NEUTRAL = /[\s.,:;!?'"״׳()\-–/\\[\]]/;
const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '<': '>', '>': '<' };

// Splits text into directional runs and returns them in visual (left-to-right) order.
// Hebrew runs are reversed character by character; number and Latin runs keep their order.
export function visualRuns(text) {
  const runs = [];
  for (const ch of String(text)) {
    const dir = RTL_CHAR.test(ch) ? 'rtl' : NEUTRAL.test(ch) ? 'neutral' : 'ltr';
    const last = runs[runs.length - 1];
    if (last && last.dir === dir) last.text += ch;
    else runs.push({ dir, text: ch });
  }
  // Neutrals take the direction of their surroundings: LTR only when both neighbours are LTR
  // (so "01/02/2026" and "1,250" stay together), otherwise RTL (the paragraph direction).
  runs.forEach((r, i) => {
    if (r.dir !== 'neutral') return;
    const prev = runs[i - 1]?.dir, next = runs[i + 1]?.dir;
    r.dir = prev === 'ltr' && next === 'ltr' ? 'ltr' : 'rtl';
  });
  const merged = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && last.dir === r.dir) last.text += r.text;
    else merged.push({ ...r });
  }
  return merged.reverse().map((r) => ({
    rtl: r.dir === 'rtl',
    text: r.dir === 'rtl' ? [...r.text].reverse().map((c) => MIRROR[c] || c).join('') : r.text,
  }));
}

export const visualRtl = (text) => visualRuns(text).map((r) => r.text).join('');

let libs;
async function loadLibs() {
  if (libs) return libs;
  if (!window.PDFLib) await loadScript(PDFLIB);
  if (!window.fontkit) await loadScript(FONTKIT);
  const [heb, lat] = await Promise.all(['hebrew-400-normal.woff', 'latin-400-normal.woff']
    .map((f) => fetch(FONT + f).then((r) => { if (!r.ok) throw new Error('font'); return r.arrayBuffer(); })));
  libs = { PDFLib: window.PDFLib, fontkit: window.fontkit, heb, lat };
  return libs;
}

// Visual segments, each drawn with one font: Hebrew letters from the Hebrew subset, everything else
// (digits, punctuation, spaces) from the Latin subset. fontkit lays out a Hebrew string right to left by
// itself, so Hebrew segments are handed to it in logical order (the visual text reversed back).
// Characters the font subsets lack, mapped to ASCII look-alikes.
const ASCII = { '–': '-', '—': '-', '•': '-', '׳': "'", '״': '"', '₪': 'NIS', ' ': ' ' };
const asciiFallback = (s) => s.replace(/[–—•׳״₪ ]/g, (c) => ASCII[c]);

function segments(runs) {
  const segs = [];
  for (const r of runs) {
    if (!r.rtl) { segs.push({ heb: false, text: asciiFallback(r.text).replace(/[^\x20-\x7E]/g, '') }); continue; }
    for (const m of asciiFallback(r.text).matchAll(/[֐-׿יִ-ﭏ]+|[^֐-׿יִ-ﭏ]+/g)) {
      const heb = RTL_CHAR.test(m[0]);
      segs.push({ heb, text: heb ? [...m[0]].reverse().join('') : m[0].replace(/[^\x20-\x7E]/g, '') });
    }
  }
  return segs;
}

function measure(runs, fonts, size) {
  return segments(runs).reduce((w, s) => w + (s.heb ? fonts.heb : fonts.lat).widthOfTextAtSize(s.text, size), 0);
}

function drawRuns(page, runs, x, y, size, fonts, color) {
  for (const s of segments(runs)) {
    const font = s.heb ? fonts.heb : fonts.lat;
    if (s.text.trim()) page.drawText(s.text, { x, y, size, font, color });
    x += font.widthOfTextAtSize(s.text, size);
  }
}

// Draws one field. align 'right' (default, x is the right edge), 'center' or 'left'.
export function drawField(page, spec, value, fonts, rgb) {
  const color = rgb(0.05, 0.15, 0.55);
  const size = spec.size || 9;
  if (spec.type === 'check') {
    if (!value) return;
    page.drawText('X', { x: spec.x, y: spec.y, size: size + 1, font: fonts.lat, color });
    return;
  }
  const text = String(value ?? '').trim();
  if (!text) return;
  if (spec.type === 'boxes') {
    [...text].forEach((ch, i) => {
      const w = fonts.lat.widthOfTextAtSize(ch, size);
      page.drawText(ch, { x: spec.x + i * spec.step - w / 2, y: spec.y, size, font: fonts.lat, color });
    });
    return;
  }
  const runs = visualRuns(text);
  let fit = size;
  while (spec.maxWidth && fit > 5 && measure(runs, fonts, fit) > spec.maxWidth) fit -= 0.5;
  const width = measure(runs, fonts, fit);
  const align = spec.align || 'right';
  const x = align === 'right' ? spec.x - width : align === 'center' ? spec.x - width / 2 : spec.x;
  drawRuns(page, runs, x, spec.y, fit, fonts, color);
}

// A field with "repeat": n and "dy" becomes n fields; "{i}" in its key is replaced with 0..n-1.
export function expandFields(fields) {
  return fields.flatMap((f) => !f.repeat ? [f]
    : Array.from({ length: f.repeat }, (_, i) => ({ ...f, repeat: undefined, key: f.key.replace('{i}', i), y: f.y + i * f.dy })));
}

// Wraps Hebrew text into lines no wider than maxWidth.
function wrap(text, fonts, size, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (line && measure(visualRuns(next), fonts, size) > maxWidth) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// Fills the form and appends an instructions page (marked as not for submission).
// values: { fieldKey: value }. Returns the PDF bytes and the exact values written, for the auditor.
export async function fillForm(form, pdfBytes, values, { instructions = [], audit = null } = {}) {
  const { PDFLib, fontkit, heb, lat } = await loadLibs();
  const { PDFDocument, rgb } = PDFLib;
  const doc = await PDFDocument.load(pdfBytes);
  doc.registerFontkit(fontkit);
  doc.setTitle(form.title, { showInWindowTitleBar: true });
  doc.setLanguage('he-IL');
  const fonts = { heb: await doc.embedFont(heb, { subset: true }), lat: await doc.embedFont(lat, { subset: true }) };
  const pages = doc.getPages();
  const written = {};

  for (const spec of expandFields(form.fields)) {
    const value = values[spec.key];
    if (value === undefined || value === null || value === '' || value === false) continue;
    drawField(pages[spec.page - 1], spec, value, fonts, rgb);
    written[spec.key] = value;
  }

  // Disclaimer strip on every page of the form.
  for (const page of pages) {
    const { width } = page.getSize();
    drawField(page, { x: width / 2, y: 6, size: 6.5, align: 'center' }, DISCLAIMER, fonts, rgb);
  }

  // Instructions page.
  const page = doc.addPage([595.28, 841.89]);
  const ink = rgb(0.06, 0.09, 0.16);
  let y = 790;
  const line = (text, size = 11, gap = 18) => {
    for (const l of wrap(text, fonts, size, 500)) {
      drawRuns(page, visualRuns(l), 545 - measure(visualRuns(l), fonts, size), y, size, fonts, ink);
      y -= gap;
    }
  };
  line('דף הנחיות של ZchutAI – לא להגשה', 16, 28);
  line(form.title, 12, 22);
  if (audit) line(`ציון ביטחון של הבודק האוטומטי: ${audit.confidence_score}%`, 11, 20);
  if (audit?.discrepancies?.length) {
    line('שדות שכדאי לבדוק לפני החתימה:', 11, 18);
    for (const d of audit.discrepancies) line('• ' + d.message, 10, 16);
  }
  y -= 8;
  line('איך מגישים:', 12, 20);
  instructions.forEach((s, i) => line(`${i + 1}. ${s}`, 10.5, 17));
  y -= 10;
  line(DISCLAIMER, 9.5, 15);
  return { bytes: await doc.save(), written };
}

export async function fetchBytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('form-missing');
  return new Uint8Array(await r.arrayBuffer());
}
