// Analysis on top of parsed + categorized months: month summaries, trend series, month-over-month changes.

import { categorize, summarize, normalize } from "./rules/categorize.js";
import { SEED_RULES, INCOME_CATEGORIES } from "./rules/seed.js";

export function optionsFor(settings) {
  // User rules first, then the generic seed rules.
  return { rules: [...settings.rules, ...SEED_RULES], holderNames: settings.holderNames, splits: settings.splits };
}

export function analyzeMonth(key, month, settings) {
  const options = optionsFor(settings);
  const transactions = month.transactions.map((t) => ({ ...t, categorization: categorize(t, options) }));
  return {
    month: key,
    statementNo: month.statementNo,
    openingCents: month.openingCents,
    closingCents: month.closingCents,
    transactions,
    summary: summarize(transactions),
  };
}

/** All months, oldest first. */
export function analyzeAll(vault) {
  return Object.keys(vault.months)
    .sort()
    .map((key) => analyzeMonth(key, vault.months[key], vault.settings));
}

export function trendSeries(analyzed) {
  return analyzed.map((a) => ({
    month: a.month,
    incomeCents: a.summary.regularIncomeCents,
    expensesCents: a.summary.regularExpensesCents,
    balanceCents: a.summary.regularBalanceCents,
    netCents: a.summary.netCents,
    closingCents: a.closingCents,
  }));
}

const isRecurring = (t) =>
  /dauerauftrag|gehalt/i.test(t.type) || t.purpose.some((p) => /^Mandat:/i.test(p));

/** Regular payments (direct debits, standing orders, salary) keyed by counterparty. Flagged parts are left out. */
function recurringMap(a) {
  const map = new Map();
  for (const t of a.transactions) {
    if (!isRecurring(t)) continue;
    const regular = t.categorization.parts.filter((p) => !p.flag);
    if (regular.length === 0) continue;
    const key = normalize(t.counterparty);
    const cents = regular.reduce((s, p) => s + p.amountCents, 0);
    const entry = map.get(key) ?? { name: t.counterparty, cents: 0 };
    entry.cents += cents;
    map.set(key, entry);
  }
  return map;
}

/** Differences of `cur` compared with `prev` (both from analyzeAll). */
export function compareMonths(prev, cur) {
  const categories = new Set([...Object.keys(prev.summary.byCategory), ...Object.keys(cur.summary.byCategory)]);
  const rows = [...categories].map((category) => {
    const prevCents = prev.summary.byCategory[category] ?? 0;
    const curCents = cur.summary.byCategory[category] ?? 0;
    return {
      category,
      kind: INCOME_CATEGORIES.includes(category) ? "income" : "expense",
      prevCents,
      curCents,
      deltaCents: curCents - prevCents,
      deltaPct: prevCents !== 0 ? (curCents - prevCents) / Math.abs(prevCents) : null,
    };
  });
  rows.sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents));

  const before = recurringMap(prev);
  const now = recurringMap(cur);
  const added = [...now].filter(([k]) => !before.has(k)).map(([, v]) => v);
  const missing = [...before].filter(([k]) => !now.has(k)).map(([, v]) => v);

  const kpi = (f) => ({ prev: f(prev.summary), cur: f(cur.summary), delta: f(cur.summary) - f(prev.summary) });
  return {
    rows,
    recurring: { added, missing },
    kpis: {
      income: kpi((s) => s.regularIncomeCents),
      expenses: kpi((s) => s.regularExpensesCents),
      balance: kpi((s) => s.regularBalanceCents),
    },
  };
}
