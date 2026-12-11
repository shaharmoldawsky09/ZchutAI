/**
 * ZchutAI waitlist → Google Sheet
 *
 * Setup (one time):
 * 1. Create a new Google Sheet (e.g. "ZchutAI Waitlist").
 * 2. Extensions → Apps Script. Replace the editor contents with this file. Save.
 * 3. Deploy → New deployment → type "Web app".
 *      Execute as: Me
 *      Who has access: Anyone
 *    Click Deploy, approve the permissions, and copy the Web app URL (ends with /exec).
 * 4. Paste that URL into WAITLIST_ENDPOINT in website/index.html.
 *
 * After editing this script later: Deploy → Manage deployments → Edit → Version: New version.
 * (The /exec URL stays the same.)
 */

const SHEET_NAME = 'Waitlist';
const HEADERS = ['תאריך', 'שם', 'אימייל', 'תחום', 'מקור'];
const SEGMENTS = { reserve: 'מילואים', family: 'משפחה', both: 'שניהם' };

function doPost(e) {
  const p = (e && e.parameter) || {};

  // Honeypot: real users never fill the hidden "company" field.
  if (p.company) return json({ ok: true });

  const email = String(p.email || '').trim().toLowerCase();
  const name = String(p.name || '').trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return json({ ok: false, error: 'invalid_email' });
  }
  const segment = SEGMENTS[p.segment] || '';
  const source = String(p.source || '').slice(0, 200);

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet();
    // Skip duplicates (same email already on the list).
    const last = sheet.getLastRow();
    if (last > 1) {
      const emails = sheet.getRange(2, 3, last - 1, 1).getValues().flat();
      if (emails.indexOf(email) !== -1) return json({ ok: true, duplicate: true });
    }
    // Prefix with ' so Sheets never treats user input as a formula.
    sheet.appendRow([new Date(), safe(name), safe(email), segment, safe(source)]);
  } finally {
    lock.releaseLock();
  }
  return json({ ok: true });
}

function doGet() {
  return json({ ok: true, service: 'zchutai-waitlist' });
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  }
  return sheet;
}

function safe(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
