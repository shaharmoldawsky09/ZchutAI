// Deterministic eligibility engine. Pure functions, no DOM, no network.
// Condition results are three-valued: true / false / null (missing information).

const known = (v) => v !== undefined && v !== null && v !== '';

export function derive(profile) {
  const p = { ...profile };
  if (known(p.days2026)) p.countedDays = p.days2026 + (known(p.priorOrder8Days) ? p.priorOrder8Days : 0);
  return p;
}

export function check(cond, p) {
  if (cond.any || cond.all) {
    const results = (cond.any || cond.all).map((c) => check(c, p));
    const decisive = Boolean(cond.any); // any: one true decides. all: one false decides.
    if (results.includes(decisive)) return decisive;
    return results.includes(null) ? null : !decisive;
  }
  const v = p[cond.field];
  if (!known(v)) return null;
  switch (cond.op) {
    case '>=': return v >= cond.value;
    case '<=': return v <= cond.value;
    case '==': return v === cond.value;
    case 'in': return cond.value.includes(v);
    default: throw new Error('Unknown operator: ' + cond.op);
  }
}

export function taxPoints(days) {
  if (days < 30) return 0;
  if (days < 40) return 0.5;
  if (days < 50) return 0.75;
  return Math.min(4, 1 + Math.floor((days - 50) / 5) * 0.25);
}

const span = (nums) => (nums.length ? { low: Math.min(...nums), high: Math.max(...nums) } : null);

// Evaluate fn for the user's tier, or for every possible tier when it is unknown.
function overTiers(table, p, fn) {
  const tiers = known(p.tier) ? [p.tier] : Object.keys(table);
  return tiers.filter((t) => table[t] !== undefined).flatMap((t) => [].concat(fn(table[t])));
}

// Returns {low, high} in shekels, {percentLow, percentHigh}, {text} or null.
export function amount(value, p) {
  const over = (n, from) => Math.max(0, n - from);
  switch (value.type) {
    case 'fixed': return { low: value.amount, high: value.amount };
    case 'text': return { text: value.text };
    case 'perDay': {
      const days = p[value.field];
      if (!known(days)) return null;
      return span(overTiers(value.rates, p, (rate) => [
        over(days, value.after) * rate,
        over(days, value.afterHigh ?? value.after) * rate,
      ]));
    }
    case 'byField': {
      const key = p[value.field];
      if (known(key)) return span(value.amounts[key] !== undefined ? [value.amounts[key]] : []);
      return span(Object.values(value.amounts));
    }
    case 'bands': {
      const days = p[value.field];
      if (!known(days)) return null;
      return span(overTiers(value.tiers, p, ({ rates, cap }) => Math.min(cap,
        Math.min(days, 30) * rates[0] + Math.min(over(days, 30), 15) * rates[1] + over(days, 45) * rates[2])));
    }
    case 'vacation': {
      if (!known(p.days2026)) return null;
      const extra = Math.min(over(p.days2026, 45), 15);
      const age = p.youngestChildAge;
      const tables = !known(age) ? [value.noKids, value.kids] : [age < 14 ? value.kids : value.noKids];
      return span(tables.flatMap((t) => overTiers(t, p, ([base, per, max]) => Math.min(max, base + per * extra))));
    }
    case 'upTo': {
      if (value.amount) return { low: 0, high: value.amount };
      const s = span(overTiers(value.byTier, p, (n) => n));
      return s && { low: 0, high: s.high };
    }
    case 'percent': {
      const s = span(overTiers(value.byTier, p, (n) => n));
      return s && { percentLow: s.low, percentHigh: s.high, of: value.of };
    }
    case 'taxPoints': {
      const days = p[value.field];
      if (!known(days)) return null;
      const points = taxPoints(days);
      return { low: points * value.pointValue, high: points * value.pointValue, points };
    }
    case 'arnona':
      if (p.commandRole === undefined || p.commandRole === '') return { text: 'עד 5%, ולמפקדים עד 25% על 100 מ״ר' };
      return { text: p.commandRole === 'none' ? 'עד 5%' : 'עד 25% על 100 מ״ר (למפקד מילואים פעיל)' };
    default: throw new Error('Unknown value type: ' + value.type);
  }
}

export function evaluate(profile, catalog) {
  const p = derive(profile);
  const results = catalog.benefits.map((benefit) => {
    const conditions = benefit.conditions.map((c) => ({ label: c.label, result: check(c, p) }));
    const status = conditions.some((c) => c.result === false) ? 'no'
      : conditions.some((c) => c.result === null) ? 'maybe' : 'yes';
    return {
      benefit,
      source: catalog.sources[benefit.source],
      status,
      conditions,
      value: status === 'no' ? null : amount(benefit.value, p),
    };
  });
  const counted = results.filter((r) => r.status === 'yes' && r.benefit.includeInTotal && r.value && r.value.high !== undefined);
  const total = counted.reduce((t, r) => ({ low: t.low + r.value.low, high: t.high + r.value.high }), { low: 0, high: 0 });
  return { results, total };
}
