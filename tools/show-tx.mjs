// Local debugging: prints full purpose lines of transactions whose text contains a fragment.
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "node:fs";
import { extractPages } from "../src/parser/extract.js";
import { parseStatement } from "../src/parser/parse.js";
import { normalize } from "../src/rules/categorize.js";

const [file, fragment] = process.argv.slice(2);
const s = parseStatement(await extractPages(getDocument, new Uint8Array(readFileSync(file))));
for (const t of s.transactions) {
  const text = normalize([t.type, t.counterparty, ...t.purpose].join(" "));
  if (text.includes(normalize(fragment))) {
    console.log(t.bookingDate, (t.amountCents / 100).toFixed(2), t.type, "|", t.counterparty);
    for (const p of t.purpose) console.log("    ", p);
  }
}
