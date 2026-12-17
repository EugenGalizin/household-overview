// Local inspection helper: prints x/y/width and text of every text item on one page.
// Not part of the app. Use a page without the address block (page 2 or later).
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "node:fs";

const file = process.argv[2];
const pageNo = Number(process.argv[3] || 2);
const data = new Uint8Array(readFileSync(file));
const doc = await getDocument({ data, isEvalSupported: false, useSystemFonts: false }).promise;
const page = await doc.getPage(pageNo);
const content = await page.getTextContent();
console.log("page size", page.view);
for (const it of content.items) {
  if (!it.str.trim()) continue;
  const [, , , , x, y] = it.transform;
  console.log(x.toFixed(1).padStart(7), y.toFixed(1).padStart(7), it.width.toFixed(1).padStart(6), JSON.stringify(it.str));
}
