// Local check: parses a statement PDF and prints only aggregate numbers (no names, no counterparties).
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "node:fs";
import { extractPages } from "../src/parser/extract.js";
import { parseStatement } from "../src/parser/parse.js";

const fmt = (c) => (c / 100).toFixed(2);

for (const file of process.argv.slice(2)) {
  const pages = await extractPages(getDocument, new Uint8Array(readFileSync(file)));
  const s = parseStatement(pages);
  const credits = s.transactions.filter((t) => t.amountCents > 0);
  const debits = s.transactions.filter((t) => t.amountCents < 0);
  console.log(`${s.month}  Auszug ${s.statementNo}  ${s.date}`);
  console.log(`  Alter Saldo ${fmt(s.openingCents)}  Neuer Saldo ${fmt(s.closingCents)}`);
  console.log(`  Buchungen ${s.transactions.length} (Gutschriften ${credits.length}, Belastungen ${debits.length})`);
  console.log(`  Summe ${fmt(s.check.sumCents)}  erwartet ${fmt(s.check.expectedCents)}  Differenz ${fmt(s.check.differenceCents)}  -> ${s.check.ok ? "OK" : "FEHLER"}`);
  console.log(`  ohne Gegenpartei: ${s.transactions.filter((t) => !t.counterparty).length}, ohne Valuta: ${s.transactions.filter((t) => !t.valueDate).length}`);
  for (const w of s.warnings) console.log(`  Warnung: ${w}`);
}
