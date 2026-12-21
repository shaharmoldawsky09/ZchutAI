// Shared in-browser document reading: pdf.js for text PDFs, Tesseract for images and scans.
// Files never leave the browser; only the libraries and OCR language models come from the CDN.

export const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

export async function pdfjsLib() {
  const pdfjs = await import(PDFJS + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  return pdfjs;
}

export async function pdfPages(fileOrBytes) {
  const pdfjs = await pdfjsLib();
  const data = fileOrBytes instanceof Uint8Array ? fileOrBytes.slice() : new Uint8Array(await fileOrBytes.arrayBuffer());
  return pdfjs.getDocument({ data }).promise;
}

export async function pdfText(doc) {
  const lines = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    const rows = new Map(); // group text items that share a baseline
    for (const item of items) {
      const y = Math.round(item.transform[5] / 3);
      rows.set(y, (rows.get(y) || '') + ' ' + item.str);
    }
    lines.push(...[...rows.entries()].sort((a, b) => b[0] - a[0]).map((r) => r[1]));
  }
  return lines.join('\n');
}

export function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Failed to load ' + src));
    document.head.appendChild(s);
  });
}

// The Hebrew model garbles digits, so documents that only need numbers and dates use 'eng' alone.
export async function ocr(images, onProgress = () => {}, langs = ['eng']) {
  if (!window.Tesseract) await loadScript(TESSERACT);
  const worker = await window.Tesseract.createWorker(langs, 1, {
    logger: (m) => m.status === 'recognizing text' && onProgress(`קוראים את המסמך… ${Math.round(m.progress * 100)}%`),
  });
  try {
    const texts = [];
    let confidence = 0;
    for (const image of images) {
      const { data } = await worker.recognize(image);
      texts.push(data.text);
      confidence += data.confidence;
    }
    const text = texts.join('\n');
    // Expose the mean OCR confidence (0-100) without breaking callers that expect a string.
    return Object.assign(new String(text), { confidence: images.length ? confidence / images.length : 0 });
  } finally {
    await worker.terminate();
  }
}

// Renders the first pages of a scanned PDF to canvases for OCR.
export async function pdfCanvases(doc, maxPages = 3) {
  const canvases = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height });
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    canvases.push(canvas);
  }
  return canvases;
}

// Text of any PDF or image. Text PDFs are read directly (confidence 100); scans and images go through OCR.
export async function readText(file, onProgress = () => {}, langs = ['eng']) {
  if (file.size > 15 * 1024 * 1024) throw new Error('too-large');
  if (file.type !== 'application/pdf') {
    onProgress('טוענים את מנוע הקריאה (בפעם הראשונה זה לוקח קצת יותר)…');
    const t = await ocr([file], onProgress, langs);
    return { text: String(t), confidence: t.confidence };
  }
  onProgress('קוראים את קובץ ה-PDF…');
  const doc = await pdfPages(file);
  const text = await pdfText(doc);
  if (text.replace(/\s/g, '').length > 40) return { text, confidence: 100 };
  onProgress('טוענים את מנוע הקריאה…');
  const t = await ocr(await pdfCanvases(doc), onProgress, langs);
  return { text: String(t), confidence: t.confidence };
}
