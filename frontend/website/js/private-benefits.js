// Private-company benefits: matching and the closed command set. Pure functions, no DOM and no network.
// No language model: results are deterministic and cost no tokens.

import { check } from './rules.js';

export const MAX_RESULTS = 10;
export const STALE_DAYS = 60;

// Only an https link on the provider's own domain may be opened.
export function safeUrl(url, domain) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === domain || u.hostname.endsWith('.' + domain));
  } catch { return false; }
}

export const isStale = (checkedAt, today) => (Date.parse(today) - Date.parse(checkedAt)) / 864e5 > STALE_DAYS;

// profile: { memberships: string[], categories: string[], ...answers to data.questions }
// today: 'YYYY-MM-DD'. Returns { results, total } where results has at most MAX_RESULTS items.
export function matchBenefits(profile, data, today, { category } = {}) {
  const memberships = profile.memberships || [];
  const chosen = profile.categories || [];
  const providers = Object.fromEntries(data.providers.map((p) => [p.id, p]));
  const matched = [];

  data.benefits.forEach((benefit, index) => {
    const provider = providers[benefit.provider];
    if (!provider || !safeUrl(benefit.url, provider.domain)) return;
    if (benefit.validUntil && benefit.validUntil < today) return;
    if (benefit.requires && !memberships.includes(benefit.requires)) return;
    if (benefit.newOnly && memberships.includes(benefit.provider)) return;
    if (category && benefit.category !== category) return;
    const conditions = benefit.conditions.map((c) => ({ label: c.label, result: check(c, profile) }));
    if (conditions.some((c) => c.result === false)) return;
    const status = conditions.some((c) => c.result === null) ? 'maybe' : 'yes';
    // Lower sorts first: chosen categories, then own memberships, then certain before missing information.
    const group = (!chosen.length || chosen.includes(benefit.category) ? '0' : '1')
      + (benefit.requires ? '0' : '1')
      + (status === 'yes' ? '0' : '1');
    matched.push({ benefit, provider, conditions, status, group, index, until: benefit.validUntil || '9999' });
  });

  // Inside a group, alternate between providers so one company does not fill the whole list.
  const order = (a, b) => a.until.localeCompare(b.until) || a.index - b.index;
  const seen = {};
  matched.sort((a, b) => a.group.localeCompare(b.group) || order(a, b));
  for (const m of matched) {
    const key = m.group + m.benefit.provider;
    m.turn = seen[key] = (seen[key] ?? -1) + 1;
  }
  matched.sort((a, b) => a.group.localeCompare(b.group) || a.turn - b.turn || order(a, b));

  return { results: matched.slice(0, MAX_RESULTS), total: matched.length };
}

const CATEGORY_WORDS = {
  'קניות': 'shopping', 'פנאי': 'leisure', 'נופש': 'travel', 'חו"ל': 'travel', 'נופש וחו"ל': 'travel',
  'תקשורת': 'telecom', 'ביטוח': 'insurance',
};

// Pasted text may carry invisible direction marks, and Hebrew gershayim is typed both ways.
const normalize = (text) => String(text ?? '')
  .replace(/[‎‏‪-‮⁦-⁩]/g, '')
  .replace(/״/g, '"')
  .trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '');

// A closed command set. Anything else is 'unknown' and gets a fixed reply.
export function parseCommand(text) {
  const t = normalize(text);
  const redeem = /^(?:ממש|ממשי|ממשו|מימוש)(?: את)?(?: ה?הטבה)?(?: מספר)? (?:# ?)?(\d{1,2})$/.exec(t);
  if (redeem) return { type: 'redeem', index: Number(redeem[1]) };
  if (t === 'עזרה') return { type: 'help' };
  if (/^(?:הכל|(?:הצג|הציגו|הצגי)(?: (?:את )?(?:הכל|כל ההטבות|ההטבות))?)$/.test(t)) return { type: 'show' };
  const word = t.replace(/^(?:(?:הצג|הציגו|הצגי)(?: את)?(?: רק)? |רק )(?:את )?/, '');
  const key = [word, word.replace(/^ה/, '')].find((w) => Object.hasOwn(CATEGORY_WORDS, w));
  return key ? { type: 'filter', category: CATEGORY_WORDS[key] } : { type: 'unknown' };
}
