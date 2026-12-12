// Agent 1, follow-up questions: a closed questionnaire built from the fields the chosen forms
// and benefits still need. No free-text chat and no language model: every question comes from FIELDS.

import { FIELDS } from './schemas.js';

const known = (v) => v !== undefined && v !== null && v !== '';

// The engines need these fields to decide eligibility, even before a form is chosen.
export const TRACK_FIELDS = {
  A: ['days2026', 'days2025', 'combat', 'children', 'firstName', 'lastName', 'idNumber', 'street', 'city', 'arnonaAccount'],
  B: ['children', 'parentRole', 'maritalStatus', 'householdSize', 'householdIncome', 'parent1Status', 'parent1Income',
    'parent2Status', 'parent2Income', 'firstName', 'lastName', 'idNumber', 'street', 'city', 'employerName', 'arnonaAccount'],
};

function isMissing(key, p) {
  if (key === 'childrenDetails') {
    return Array.isArray(p.children) && p.children.some((c) => !c.name || !c.idNumber || !c.birthDate);
  }
  return !known(p[key]);
}

// Fields that do not apply to this profile.
function irrelevant(key, p) {
  if (/^parent2/.test(key)) return p.maritalStatus === 'single';
  if (key === 'parent1StudyHours') return p.parent1Status !== 'study';
  if (key === 'parent2StudyHours') return p.parent2Status !== 'study' || p.maritalStatus === 'single';
  if (key === 'parentRole' || key === 'childrenDetails') return Array.isArray(p.children) && p.children.length === 0;
  return false;
}

// Returns the questions still open, in a stable order: track fields first, then form requirements.
export function missingFields(profile, tracks, forms = []) {
  const keys = [];
  const add = (k) => { if (!keys.includes(k)) keys.push(k); };
  for (const t of tracks) (TRACK_FIELDS[t] || []).forEach(add);
  for (const f of forms) (f.required || []).forEach(add);
  // Study hours are only asked once the status is known to be 'study'.
  add('parent1StudyHours'); add('parent2StudyHours');
  if (tracks.includes('B')) add('childrenDetails');

  return keys
    .filter((k) => !irrelevant(k, profile) && isMissing(k, profile))
    .filter((k) => k === 'childrenDetails' ? forms.some((f) => f.required?.includes('childrenDetails')) : true)
    .filter((k) => !/StudyHours$/.test(k) || ['parent1Status', 'parent2Status'].some((s) => profile[s] === 'study'))
    .map((key) => key === 'childrenDetails'
      ? { key, label: 'פרטי הילדים לטופס 101 (שם, תעודת זהות ותאריך לידה)', type: 'childrenDetails' }
      : { key, ...FIELDS[key] });
}

// A children row with details but no birth date would otherwise be dropped without a word.
export const childMissingBirthDate = (c) => !c.birthDate && Boolean(c.name || c.idNumber || c.inDaycare || c.partialDate);

// Converts a raw form answer to the profile's type. Returns undefined for an empty answer.
// Text that cannot be converted is returned as is, so validation reports it instead of dropping it.
export function coerceAnswer(key, raw) {
  const spec = FIELDS[key];
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (!spec) return raw;
  switch (spec.type) {
    case 'number': case 'money': { const n = Number(String(raw).replace(/[,₪\s]/g, '')); return Number.isFinite(n) ? n : String(raw).trim(); }
    case 'bool': return raw === true || raw === 'yes';
    case 'id': { const s = String(raw).replace(/[\s-]/g, ''); return /^\d*$/.test(s) ? s : String(raw).trim(); }
    default: return typeof raw === 'string' ? raw.trim() : raw;
  }
}
