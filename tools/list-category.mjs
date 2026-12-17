// Local debugging: lists entries of selected categories (merchant text only).
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "node:fs";
import { extractPages } from "../src/parser/extract.js";
import { parseStatement } from "../src/parser/parse.js";
import { categorize } from "../src/rules/categorize.js";
import { options } from "./load-config.mjs";

const [file, ...cats] = process.argv.slice(2);
const s = parseStatement(await extractPages(getDocument, new Uint8Array(readFileSync(file))));
for (const t of s.transactions) {
  const c = categorize(t, options);
  const label = c.unclear ? "UNKLAR" : c.parts.map((p) => p.category).join("+");
  if (cats.includes("ALL") || cats.includes(label)) {
    console.log(`${label.padEnd(20)} ${(t.amountCents / 100).toFixed(2).padStart(10)}  ${t.type} | ${t.counterparty} | ${t.purpose.slice(0, 2).join(" / ").slice(0, 70)}`);
  }
}
