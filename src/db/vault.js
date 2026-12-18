// Vault data model: validation of untrusted data (backups, config files, imports) and merging.
// Everything that enters the vault passes through the clean* functions, which rebuild objects
// from known fields only.

import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "../rules/seed.js";

export const emptyVault = () => ({
  version: 1,
  settings: { holderNames: [], rules: [], splits: [] },
  months: {},
});

const fail = () => {
  throw new Error("Ungültige Daten");
};
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v, max) => typeof v === "string" && v.length <= max;
const isCents = (v) => Number.isSafeInteger(v) && Math.abs(v) < 1e12;
const isArr = (v, max) => Array.isArray(v) && v.length <= max;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const RULE_CATEGORIES = new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, "Eigenübertrag"]);
const FLAGS = new Set(["projekt", "durchlauf", "eigen"]);

/** Renamed categories: rules and backups saved under the old name are read under the new one. */
const RENAMED = { Nebenkosten: "Fix Nebenkosten Haus" };
const currentName = (c) => (typeof c === "string" && Object.hasOwn(RENAMED, c) ? RENAMED[c] : c);

export function cleanRule(r) {
  if (!isObj(r) || !isStr(r.category, 60) || !RULE_CATEGORIES.has(currentName(r.category))) fail();
  const out = { category: currentName(r.category) };
  if (r.type != null) {
    if (!isStr(r.type, 60)) fail();
    out.type = r.type;
  }
  if (r.any != null) {
    if (!isArr(r.any, 50) || !r.any.every((x) => isStr(x, 80) && x.length > 0)) fail();
    out.any = [...r.any];
  }
  if (out.type === undefined && out.any === undefined) fail();
  if (r.flag != null) {
    if (!FLAGS.has(r.flag)) fail();
    out.flag = r.flag;
  }
  if (r.project != null) {
    if (!isStr(r.project, 80)) fail();
    out.project = r.project;
  }
  return out;
}

function cleanSplit(s) {
  if (!isObj(s) || !isStr(s.date, 10) || !DATE_RE.test(s.date) || !isCents(s.amountCents)) fail();
  if (!isArr(s.parts, 10) || s.parts.length === 0) fail();
  const parts = s.parts.map((p) => {
    if (!isObj(p) || !isStr(p.category, 60) || !RULE_CATEGORIES.has(currentName(p.category)) || !isCents(p.amountCents)) fail();
    const out = { category: currentName(p.category), amountCents: p.amountCents };
    if (p.flag != null) {
      if (!FLAGS.has(p.flag)) fail();
      out.flag = p.flag;
    }
    if (p.project != null) {
      if (!isStr(p.project, 80)) fail();
      out.project = p.project;
    }
    return out;
  });
  if (parts.reduce((a, p) => a + p.amountCents, 0) !== s.amountCents) fail();
  return { date: s.date, amountCents: s.amountCents, parts };
}

export function cleanSettings(s) {
  if (!isObj(s)) fail();
  const holderNames = s.holderNames ?? [];
  const rules = s.rules ?? [];
  const splits = s.splits ?? [];
  if (!isArr(holderNames, 10) || !holderNames.every((n) => isStr(n, 80))) fail();
  if (!isArr(rules, 500) || !isArr(splits, 200)) fail();
  return {
    holderNames: holderNames.map((n) => n.trim()).filter(Boolean),
    rules: rules.map(cleanRule),
    splits: splits.map(cleanSplit),
  };
}

function cleanTransaction(t) {
  if (!isObj(t) || !isStr(t.bookingDate, 10) || !DATE_RE.test(t.bookingDate)) fail();
  if (t.valueDate !== null && !(isStr(t.valueDate, 10) && DATE_RE.test(t.valueDate))) fail();
  if (!isStr(t.type, 60) || !isStr(t.counterparty, 200) || !isCents(t.amountCents)) fail();
  if (!isArr(t.purpose, 30) || !t.purpose.every((p) => isStr(p, 300))) fail();
  return {
    bookingDate: t.bookingDate,
    valueDate: t.valueDate,
    type: t.type,
    counterparty: t.counterparty,
    purpose: [...t.purpose],
    amountCents: t.amountCents,
  };
}

export function cleanMonth(m) {
  if (!isObj(m) || !isStr(m.importedAt, 40)) fail();
  if (m.statementNo !== null && !Number.isSafeInteger(m.statementNo)) fail();
  if (!isCents(m.openingCents) || !isCents(m.closingCents)) fail();
  if (!isArr(m.transactions, 5000)) fail();
  return {
    importedAt: m.importedAt,
    statementNo: m.statementNo,
    openingCents: m.openingCents,
    closingCents: m.closingCents,
    transactions: m.transactions.map(cleanTransaction),
  };
}

export function isMonthKey(key) {
  return typeof key === "string" && MONTH_RE.test(key);
}

/** Validates and rebuilds a whole vault. Throws "Ungültige Daten" on anything unexpected. */
export function validateVault(data) {
  if (!isObj(data) || data.version !== 1 || !isObj(data.months)) fail();
  const months = {};
  for (const key of Object.keys(data.months)) {
    if (!isMonthKey(key)) fail();
    months[key] = cleanMonth(data.months[key]);
  }
  return { version: 1, settings: cleanSettings(data.settings), months };
}

const ruleKey = (r) => JSON.stringify(r);
const splitKey = (s) => `${s.date}|${s.amountCents}`;

/** Merges a backup into the local vault. A month is taken from the backup when it is missing
 *  locally or was imported later. Settings are combined; local entries stay first. */
export function mergeVaults(local, incoming) {
  const months = { ...local.months };
  for (const [key, month] of Object.entries(incoming.months)) {
    if (!months[key] || month.importedAt > months[key].importedAt) months[key] = month;
  }
  const holderNames = [...local.settings.holderNames];
  for (const n of incoming.settings.holderNames) if (!holderNames.includes(n)) holderNames.push(n);
  const rules = [...local.settings.rules];
  const seenRules = new Set(rules.map(ruleKey));
  for (const r of incoming.settings.rules) if (!seenRules.has(ruleKey(r))) rules.push(r);
  const splits = [...local.settings.splits];
  const seenSplits = new Set(splits.map(splitKey));
  for (const s of incoming.settings.splits) if (!seenSplits.has(splitKey(s))) splits.push(s);
  return { version: 1, settings: { holderNames, rules, splits }, months };
}

/** User rules win over seed rules, so new rules go to the front. */
export function addUserRule(vault, rule) {
  const clean = cleanRule(rule);
  const key = ruleKey(clean);
  vault.settings.rules = [clean, ...vault.settings.rules.filter((r) => ruleKey(r) !== key)].slice(0, 500);
}
