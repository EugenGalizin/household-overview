// Local check: categorizes statements and prints aggregates + category totals.
// Personal config is read from local/personal.json (gitignored).
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "node:fs";
import { extractPages } from "../src/parser/extract.js";
import { parseStatement } from "../src/parser/parse.js";
import { categorize, summarize } from "../src/rules/categorize.js";
import { options } from "./load-config.mjs";

const fmt = (c) => (c / 100).toFixed(2);
const showUnclear = process.argv.includes("--show-unclear");

for (const file of process.argv.slice(2).filter((a) => !a.startsWith("--"))) {
  const s = parseStatement(await extractPages(getDocument, new Uint8Array(readFileSync(file))));
  const txs = s.transactions.map((t) => ({ ...t, categorization: categorize(t, options) }));
  const sum = summarize(txs);
  console.log(`${s.month}  Bilanzcheck ${s.check.ok ? "OK" : "FEHLER"}`);
  console.log(`  Nettoveränderung ${fmt(sum.netCents)}  Einnahmen ${fmt(sum.regularIncomeCents)}  Ausgaben ${fmt(sum.regularExpensesCents)}  Saldo ${fmt(sum.regularBalanceCents)}`);
  console.log(`  Eigenüberträge ${fmt(sum.ownTransfersCents)}  Durchlauf ${fmt(sum.passThroughCents)}  Projekte ${JSON.stringify(Object.fromEntries(Object.entries(sum.projects).map(([k, v]) => [k, fmt(v)])))}`);
  for (const [cat, v] of Object.entries(sum.byCategory).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))) {
    console.log(`    ${cat.padEnd(24)} ${fmt(v).padStart(10)}`);
  }
  console.log(`  unklar: ${sum.unclear.length} Buchungen, ${fmt(sum.unclear.reduce((a, t) => a + t.amountCents, 0))}`);
  if (showUnclear) {
    for (const t of sum.unclear) console.log(`    ${t.bookingDate} ${fmt(t.amountCents).padStart(9)} ${t.type} | ${t.counterparty}`);
  }
}
