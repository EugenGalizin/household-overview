import { test } from "node:test";
import assert from "node:assert/strict";
import { createSession, encryptJson, openEnvelope } from "../src/db/crypto.js";
import { emptyVault, validateVault, mergeVaults, addUserRule, cleanSettings } from "../src/db/vault.js";
import { analyzeAll, compareMonths, trendSeries } from "../src/analysis.js";

const FAST = 100_000; // minimum accepted iterations, keeps tests quick

const tx = (over) => ({
  bookingDate: "2027-03-02", valueDate: "2027-03-02", type: "Lastschrift",
  counterparty: "VISA LIDL", purpose: [], amountCents: -1000, ...over,
});
const month = (txs, over = {}) => ({
  importedAt: "2027-04-01T10:00:00.000Z", statementNo: 3, openingCents: 0, closingCents: 0, transactions: txs, ...over,
});
const vaultWith = (months, settings = {}) => ({ ...emptyVault(), settings: { ...emptyVault().settings, ...settings }, months });

test("encrypt/decrypt round trip with the right passphrase", async () => {
  const s = await createSession("correct horse", FAST);
  const env = await encryptJson(s, { a: 1, text: "Übung" });
  const { data } = await openEnvelope("correct horse", env);
  assert.deepEqual(data, { a: 1, text: "Übung" });
});

test("wrong passphrase and tampered data fail with a generic error", async () => {
  const s = await createSession("correct horse", FAST);
  const env = await encryptJson(s, { a: 1 });
  await assert.rejects(() => openEnvelope("wrong", env), /Passphrase falsch/);
  const flipped = { ...env, ct: (env.ct[0] === "A" ? "B" : "A") + env.ct.slice(1) };
  await assert.rejects(() => openEnvelope("correct horse", flipped), /Passphrase falsch/);
});

test("each encryption uses a fresh IV", async () => {
  const s = await createSession("pw", FAST);
  const a = await encryptJson(s, { x: 1 });
  const b = await encryptJson(s, { x: 1 });
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ct, b.ct);
});

test("malformed envelopes are rejected before key derivation", async () => {
  await assert.rejects(() => openEnvelope("pw", null), /kein gültiges Backup/);
  await assert.rejects(() => openEnvelope("pw", { v: 1, kdf: "PBKDF2-SHA256", iter: 2 ** 40, salt: "x", iv: "y", ct: "z" }), /kein gültiges Backup/);
});

test("validateVault accepts a clean vault and rebuilds objects", () => {
  const v = vaultWith({ "2027-03": month([tx({})]) });
  const out = validateVault(JSON.parse(JSON.stringify({ ...v, extra: "ignored" })));
  assert.equal(out.extra, undefined);
  assert.equal(out.months["2027-03"].transactions.length, 1);
});

test("validateVault rejects bad structure", () => {
  assert.throws(() => validateVault({ version: 2, months: {}, settings: {} }), /Ungültige Daten/);
  assert.throws(() => validateVault(vaultWith({ "2027-13": month([]) })), /Ungültige Daten/);
  assert.throws(() => validateVault(vaultWith({ "2027-03": month([tx({ amountCents: 1.5 })]) })), /Ungültige Daten/);
  assert.throws(() => validateVault(vaultWith({ "2027-03": month([tx({ bookingDate: "heute" })]) })), /Ungültige Daten/);
});

test("settings: unknown categories, bad flags and unbalanced splits are rejected", () => {
  assert.throws(() => cleanSettings({ rules: [{ category: "Hacker", any: ["x"] }] }), /Ungültige Daten/);
  assert.throws(() => cleanSettings({ rules: [{ category: "Kita", any: ["x"], flag: "evil" }] }), /Ungültige Daten/);
  assert.throws(() => cleanSettings({ rules: [{ category: "Kita" }] }), /Ungültige Daten/);
  assert.throws(() => cleanSettings({ splits: [{ date: "2027-03-02", amountCents: -100, parts: [{ category: "Kita", amountCents: -50 }] }] }), /Ungültige Daten/);
  const ok = cleanSettings({ holderNames: [" A B "], rules: [{ category: "Kita", any: ["x"] }] });
  assert.deepEqual(ok.holderNames, ["A B"]);
});

test("settings: a rule saved under the old category name 'Nebenkosten' is read as 'Fix Nebenkosten Haus'", () => {
  const s = cleanSettings({
    rules: [{ category: "Nebenkosten", any: ["x"] }],
    splits: [{ date: "2027-03-02", amountCents: -100, parts: [{ category: "Nebenkosten", amountCents: -100 }] }],
  });
  assert.equal(s.rules[0].category, "Fix Nebenkosten Haus");
  assert.equal(s.splits[0].parts[0].category, "Fix Nebenkosten Haus");
});


test("mergeVaults keeps the newer import per month and combines settings without duplicates", () => {
  const local = vaultWith({ "2027-03": month([tx({})], { importedAt: "2027-04-01T00:00:00Z" }) }, { holderNames: ["A B"], rules: [{ category: "Kita", any: ["x"] }] });
  const incoming = vaultWith(
    { "2027-03": month([tx({}), tx({ amountCents: -5 })], { importedAt: "2027-05-01T00:00:00Z" }), "2027-04": month([tx({})]) },
    { holderNames: ["A B", "C D"], rules: [{ category: "Kita", any: ["x"] }, { category: "Freizeit", any: ["y"] }] },
  );
  const m = mergeVaults(local, incoming);
  assert.equal(m.months["2027-03"].transactions.length, 2);
  assert.ok(m.months["2027-04"]);
  assert.deepEqual(m.settings.holderNames, ["A B", "C D"]);
  assert.equal(m.settings.rules.length, 2);
});

test("addUserRule puts new rules first and avoids duplicates", () => {
  const v = emptyVault();
  addUserRule(v, { category: "Kita", any: ["a"] });
  addUserRule(v, { category: "Freizeit", any: ["b"] });
  addUserRule(v, { category: "Kita", any: ["a"] });
  assert.deepEqual(v.settings.rules.map((r) => r.category), ["Kita", "Freizeit"]);
});

test("analysis: summaries, trend series and month comparison", () => {
  const gehalt = tx({ type: "Gehalt/Rente", counterparty: "Firma", amountCents: 300000 });
  const v = vaultWith({
    "2027-02": month([gehalt, tx({ counterparty: "VISA LIDL", amountCents: -10000 }), tx({ counterparty: "Stadtwerke", purpose: ["Mandat: 1"], amountCents: -5000 })]),
    "2027-03": month([gehalt, tx({ counterparty: "VISA LIDL", amountCents: -15000 }), tx({ counterparty: "Neuer Anbieter", purpose: ["Mandat: 2"], amountCents: -2000 })]),
  });
  const all = analyzeAll(v);
  assert.deepEqual(all.map((a) => a.month), ["2027-02", "2027-03"]);
  assert.equal(all[0].summary.regularIncomeCents, 300000);
  assert.equal(all[0].summary.regularExpensesCents, 15000);
  const trend = trendSeries(all);
  assert.equal(trend[1].expensesCents, 17000);
  const cmp = compareMonths(all[0], all[1]);
  const food = cmp.rows.find((r) => r.category === "Lebensmittel");
  assert.equal(food.deltaCents, 5000);
  assert.equal(food.deltaPct, 0.5);
  assert.deepEqual(cmp.recurring.added.map((x) => x.name), ["Neuer Anbieter"]);
  assert.deepEqual(cmp.recurring.missing.map((x) => x.name), ["Stadtwerke"]);
  assert.equal(cmp.kpis.expenses.delta, 2000);
});
