// PDF import: parse a statement PDF on the device and turn it into a vault month record.

import { extractPages } from "./parser/extract.js";
import { parseStatement } from "./parser/parse.js";
import { cleanMonth } from "./db/vault.js";

const MAX_PDF_BYTES = 30 * 1024 * 1024;

export async function parsePdfFile(file) {
  if (file.size > MAX_PDF_BYTES) throw new Error("Die Datei ist zu groß.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") throw new Error("Das ist keine PDF-Datei.");
  const pdfjs = await import("../vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  const pages = await extractPages(pdfjs.getDocument, bytes);
  return parseStatement(pages);
}

const recheck = (s) => {
  s.check.sumCents = s.transactions.reduce((a, t) => a + t.amountCents, 0);
  s.check.differenceCents = s.check.sumCents - s.check.expectedCents;
  s.check.ok = s.check.differenceCents === 0 && s.warnings.length === 0;
};

/** Indexes of single transactions whose sign flip would make the balance check pass. */
export function suggestFlips(s) {
  if (s.check.ok || s.check.differenceCents === 0) return [];
  return s.transactions.flatMap((t, i) => (2 * t.amountCents === s.check.differenceCents ? [i] : []));
}

export function flipSign(s, index) {
  s.transactions[index].amountCents *= -1;
  recheck(s);
}

/** Month record for the vault. Only transaction data is kept: no name, address, IBAN or account number. */
export function toMonthRecord(s) {
  return cleanMonth({
    importedAt: new Date().toISOString(),
    statementNo: s.statementNo,
    openingCents: s.openingCents,
    closingCents: s.closingCents,
    transactions: s.transactions.map((t) => ({
      bookingDate: t.bookingDate,
      valueDate: t.valueDate,
      type: t.type.slice(0, 60),
      counterparty: t.counterparty.slice(0, 200),
      purpose: t.purpose.slice(0, 30).map((p) => p.slice(0, 300)),
      amountCents: t.amountCents,
    })),
  });
}

export function neighbourMonthKey(key, offset) {
  const d = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Opening balance must equal the previous month's closing balance (and vice versa for the next month). */
export function continuityWarnings(vault, key, s) {
  const out = [];
  const prev = vault.months[neighbourMonthKey(key, -1)];
  const next = vault.months[neighbourMonthKey(key, 1)];
  if (prev && prev.closingCents !== s.openingCents) out.push("Alter Saldo passt nicht zum Neuen Saldo des Vormonats – fehlt eine Buchung oder ein Auszug?");
  if (next && next.openingCents !== s.closingCents) out.push("Neuer Saldo passt nicht zum Alten Saldo des Folgemonats.");
  return out;
}
