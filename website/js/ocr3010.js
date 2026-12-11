// Reads Form 3010 entirely in the browser. The file is never uploaded anywhere:
// only the libraries and the OCR language model are downloaded from the CDN.

import { pdfPages, pdfText, pdfCanvases, ocr } from './ocr-core.js';

const DAY = 86400000;
const DATE = /(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/g;

function toDay(d, m, y) {
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const time = Date.UTC(year, m - 1, d);
  const date = new Date(time);
  if (year < 2015 || year > 2035 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== Number(d)) return null;
  return time / DAY;
}

// A service period is a text line holding two or more dates. Overlapping periods are counted once.
export function parse3010(text) {
  const periods = [];
  for (const line of text.split(/\n/)) {
    const dates = [...line.matchAll(DATE)].map((m) => toDay(m[1], m[2], m[3])).filter((d) => d !== null);
    if (dates.length < 2) continue;
    const [a, b] = dates;
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    if (end - start <= 366) periods.push([start, end]);
  }
  const days = new Set();
  for (const [start, end] of periods) for (let d = start; d <= end; d++) days.add(d);

  const inRange = (from, to) => [...days].filter((d) => d >= from && d <= to).length;
  const year = (y) => inRange(Date.UTC(y, 0, 1) / DAY, Date.UTC(y, 11, 31) / DAY);
  return {
    periods: periods.length,
    days2026: year(2026),
    days2025: year(2025),
    // From 7.10.23 to end of 2025. The form does not reliably say which order type each period was.
    priorDays: inRange(Date.UTC(2023, 9, 7) / DAY, Date.UTC(2025, 11, 31) / DAY),
  };
}

export async function read3010(file, onProgress = () => {}) {
  if (file.size > 15 * 1024 * 1024) throw new Error('too-large');
  if (file.type !== 'application/pdf') {
    onProgress('טוענים את מנוע הקריאה (בפעם הראשונה זה לוקח קצת יותר)…');
    return parse3010(await ocr([file], onProgress));
  }
  onProgress('קוראים את קובץ ה-PDF…');
  const doc = await pdfPages(file);
  const result = parse3010(await pdfText(doc));
  if (result.periods) return result;

  // Scanned PDF: render the first pages to images and OCR them.
  const canvases = await pdfCanvases(doc);
  onProgress('טוענים את מנוע הקריאה…');
  return parse3010(await ocr(canvases, onProgress));
}
