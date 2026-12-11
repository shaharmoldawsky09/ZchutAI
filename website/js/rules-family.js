// Deterministic rules for track B (family, children and income) plus the track A form-level
// calculations. Pure functions, no DOM, no network. Missing information yields status 'maybe'.

import { taxPoints } from './rules.js';

const known = (v) => v !== undefined && v !== null && v !== '';

// Income-test arnona discount (regulation 2(a)(8)). Income is the household's average gross monthly income.
export function arnonaIncomeDiscount(p, table) {
  const missing = ['householdSize', 'householdIncome'].filter((f) => !known(p[f]));
  if (missing.length) return { status: 'maybe', percent: null, missing };
  const size = Math.max(1, Math.floor(p.householdSize));
  const ceilings = size <= 9 ? table.ceilings[String(size)]
    : table.ceilings['9'].map((c, i) => c + (size - 9) * table.perExtraPerson[i]);
  const band = ceilings.findIndex((ceiling) => p.householdIncome <= ceiling);
  if (band === -1) return { status: 'no', percent: 0, ceiling: ceilings[ceilings.length - 1], missing: [] };
  return { status: 'yes', percent: table.percents[band], ceiling: ceilings[band], missing: [] };
}

// Credit points for children, by the age each child reaches during the tax year.
export function parentCreditPoints(p, table, taxYear = table.taxYear) {
  const missing = [];
  if (!Array.isArray(p.children)) missing.push('children');
  if (!known(p.parentRole)) missing.push('parentRole');
  if (missing.length) return { status: 'maybe', points: null, missing };
  const role = p.parentRole === 'father' ? 'father' : 'mother';
  const perChild = p.children.map((c) => {
    const age = taxYear - c.birthYear;
    const row = table.byAge.find((r) => age >= r.from && age <= r.to);
    return { birthYear: c.birthYear, age, points: row ? row[role] : 0 };
  });
  const points = perChild.reduce((t, c) => t + c.points, 0);
  return {
    status: points > 0 ? 'yes' : 'no', points, perChild, missing: [],
    monthly: points * table.pointValueMonthly, yearly: points * table.pointValueYearly,
  };
}

// Reservist credit points on Form 101 for tax year 2026 are based on 2025 service days (combat only).
export function reservistCreditPoints(p, pointValueYearly = 2904) {
  const missing = ['combat', 'days2025'].filter((f) => !known(p[f]));
  if (p.combat === false) return { status: 'no', points: 0, missing: [] };
  if (missing.length) return { status: 'maybe', points: null, missing };
  const points = taxPoints(p.days2025);
  return { status: points > 0 ? 'yes' : 'no', points, yearly: points * pointValueYearly, monthly: points * pointValueYearly / 12, missing: [] };
}

const under18 = (children, year) => (children || []).filter((c) => year - c.birthYear < 18);

// Ministry of Labor daycare subsidy, school year תשפ״ז. Returns per-capita income, work tests and tier adjustments.
export function daycare(p, rules, year = 2026) {
  const single = p.maritalStatus === 'single';
  const need = ['maritalStatus', 'children', 'parent1Income', 'parent1Status'];
  if (!single) need.push('parent2Income', 'parent2Status');
  const missing = need.filter((f) => !known(p[f]));
  const inDaycare = (p.children || []).filter((c) => c.inDaycare).length;
  if (Array.isArray(p.children) && inDaycare === 0) return { status: 'no', reason: 'no-child-in-daycare', missing: [] };
  if (missing.length) return { status: 'maybe', perCapita: null, missing };

  const kids = under18(p.children, year).length;
  // Section 4.2: two parents = total income / (parents + children under 18).
  // Single parent = 50% of gross / (parent + children + one extra person).
  const perCapita = single
    ? Math.round((p.parent1Income * 0.5) / (1 + kids + 1))
    : Math.round((p.parent1Income + p.parent2Income) / (2 + kids));

  // Section 3.2: minimum work or study, reduced for single parents or 3+ children in care.
  const reduced = single || inDaycare >= 3;
  const m = rules.minimum;
  const meets = (status, income, hours) => {
    if (status === 'work') return income >= (reduced ? m.workIncomeReduced : m.workIncome);
    if (status === 'study') return known(hours) ? hours >= (reduced ? m.studyHoursReduced : m.studyHours) : null;
    if (status === 'unemployed') return true; // eligibility rests on receiving unemployment benefit (section 3.1.4)
    return null;
  };
  const parents = single ? [meets(p.parent1Status, p.parent1Income, p.parent1StudyHours)]
    : [meets(p.parent1Status, p.parent1Income, p.parent1StudyHours), meets(p.parent2Status, p.parent2Income, p.parent2StudyHours)];
  const meetsWork = parents.includes(false) ? false : parents.includes(null) ? null : true;

  const adjustments = [];
  if (inDaycare >= 2) adjustments.push({ steps: -1, reason: 'יותר מפעוט אחד במסגרת (סעיף 4.3.1.1)' });
  if (known(p.days2025) && p.days2025 >= rules.reservistDays) adjustments.push({ steps: -1, reason: `הורה ששירת ${rules.reservistDays}+ ימי מילואים ב-${rules.reservistYear} (סעיף 4.3.1.5)` });

  let tier = null;
  if (Array.isArray(rules.tiers)) {
    const row = rules.tiers.find((t) => perCapita <= t.maxPerCapita);
    if (row) tier = Math.max(3, row.tier + adjustments.reduce((t, a) => t + a.steps, 0));
  }
  const status = meetsWork === false ? 'no' : meetsWork === null ? 'maybe' : 'yes';
  return { status, perCapita, persons: single ? kids + 2 : kids + 2, meetsWork, reduced, adjustments, tier, inDaycare, missing: [] };
}
