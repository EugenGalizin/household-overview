import { INCOME_CATEGORIES, UNCLEAR_CATEGORY } from "./seed.js";

/** Lowercase and remove all whitespace: PDF text extraction loses/adds spaces unpredictably. */
export const normalize = (text) => text.toLowerCase().replace(/\s+/g, "");

const CARD_BOILERPLATE = [/^NR\s*XXXX/i, /^ARN\d/i];

/** Text used for rule matching. Card boilerplate lines are dropped: once whitespace is removed,
 *  "...BE DE KAUFUMSATZ" would contain "edeka". */
export function matchText(tx) {
  const lines = tx.purpose.filter((l) => !CARD_BOILERPLATE.some((re) => re.test(l)));
  return normalize([tx.type, tx.counterparty, ...lines].join(" "));
}

const kindOf = (category) => (INCOME_CATEGORIES.includes(category) ? "income" : "expense");

/** Every token of a holder name (e.g. "vorname", "nachname") must appear in the counterparty. */
function matchesHolder(counterparty, holderNames) {
  const cp = normalize(counterparty);
  return holderNames.some((name) => {
    const tokens = name.toLowerCase().split(/[\s,]+/).filter(Boolean);
    return tokens.length > 0 && tokens.every((t) => cp.includes(t));
  });
}

function matchRule(rule, type, text) {
  if (!rule.type && !rule.any) return false;
  if (rule.type && rule.type !== type) return false;
  if (rule.any && !rule.any.some((fragment) => text.includes(normalize(fragment)))) return false;
  return true;
}

function part(category, amountCents, flag = null, project = null) {
  return { category, kind: kindOf(category), flag, project, amountCents };
}

const ownTransfer = (amountCents) => ({
  category: "Eigenübertrag", kind: "transfer", flag: "eigen", project: null, amountCents,
});

/**
 * Splits override automatic categorization of one transaction, e.g. one debit that covers
 * two invoices. `parts` carry signed cents and must add up to the transaction amount.
 * @typedef {{date:string, amountCents:number, parts:{category:string, amountCents:number, flag?:string, project?:string}[]}} Split
 */
function applySplit(tx, splits) {
  const split = splits.find((s) => s.date === tx.bookingDate && s.amountCents === tx.amountCents);
  if (!split) return null;
  const sum = split.parts.reduce((a, p) => a + p.amountCents, 0);
  if (sum !== tx.amountCents) throw new Error("Aufteilung stimmt nicht mit dem Buchungsbetrag überein");
  return split.parts.map((p) => part(p.category, p.amountCents, p.flag ?? null, p.project ?? null));
}

/**
 * @param {{type:string, counterparty:string, purpose:string[], amountCents:number, bookingDate:string}} tx
 * @param {{rules: object[], holderNames?: string[], splits?: Split[]}} options
 *   `rules` are checked in order; put user rules before seed rules.
 * @returns {{parts: object[], unclear: boolean}}
 */
export function categorize(tx, { rules, holderNames = [], splits = [] }) {
  const split = applySplit(tx, splits);
  if (split) return { parts: split, unclear: false };

  const type = normalize(tx.type);
  const text = matchText(tx);
  const holder = matchesHolder(tx.counterparty, holderNames);

  // Money moved in from the account holders themselves is not income.
  if (tx.amountCents > 0 && holder) return { parts: [ownTransfer(tx.amountCents)], unclear: false };

  const rule = rules.find((r) => matchRule(r, type, text));
  if (rule) {
    if (rule.category === "Eigenübertrag") return { parts: [ownTransfer(tx.amountCents)], unclear: false };
    const flag = rule.flag ?? (rule.project ? "projekt" : null);
    return { parts: [part(rule.category, tx.amountCents, flag, rule.project ?? null)], unclear: false };
  }

  if (holder) return { parts: [ownTransfer(tx.amountCents)], unclear: false };

  // A card refund (credit from a VISA merchant) reduces expenses instead of counting as income.
  const isCardRefund = tx.amountCents > 0 && /^visa/i.test(tx.counterparty);
  const kind = tx.amountCents > 0 && !isCardRefund ? "income" : "expense";
  return { parts: [part(UNCLEAR_CATEGORY[kind], tx.amountCents)], unclear: true };
}

/** Totals for one month. Flagged parts (own transfers, projects, pass-through) are excluded from regular figures. */
export function summarize(transactions) {
  const out = {
    netCents: 0,
    regularIncomeCents: 0,
    regularExpensesCents: 0,
    regularBalanceCents: 0,
    ownTransfersCents: 0,
    passThroughCents: 0,
    byCategory: {},
    projects: {},
    unclear: [],
  };
  for (const t of transactions) {
    out.netCents += t.amountCents;
    for (const p of t.categorization.parts) {
      if (p.flag === "eigen") out.ownTransfersCents += p.amountCents;
      else if (p.flag === "durchlauf") out.passThroughCents += p.amountCents;
      else if (p.flag === "projekt") out.projects[p.project] = (out.projects[p.project] ?? 0) + p.amountCents;
      else if (p.kind === "income") {
        out.regularIncomeCents += p.amountCents;
        out.byCategory[p.category] = (out.byCategory[p.category] ?? 0) + p.amountCents;
      } else {
        // Refunds in an expense category reduce that category.
        out.regularExpensesCents -= p.amountCents;
        out.byCategory[p.category] = (out.byCategory[p.category] ?? 0) - p.amountCents;
      }
    }
    if (t.categorization.unclear) out.unclear.push(t);
  }
  out.regularBalanceCents = out.regularIncomeCents - out.regularExpensesCents;
  return out;
}
