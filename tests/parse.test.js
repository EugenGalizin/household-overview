import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAmount, parseDate, parseStatement } from "../src/parser/parse.js";

// Synthetic statement: made-up names, amounts and layout positions that mirror the ING format.
const it = (str, x, y, width = 40) => ({ str, x, y, width });

function header(month = "Kontoauszug März 2027", opening = "100,00", closing = "78,50") {
  return [
    it("Girokonto Nummer 0000000000", 70.8, 530),
    it(month, 70.8, 517.8),
    it("Datum", 311.7, 670.5),
    it("31.03.2027", 499.8, 670.5),
    it("Auszugsnummer", 311.7, 657.9),
    it("3", 540.6, 657.9, 12),
    it("Alter Saldo", 311.7, 627.3),
    it(`${opening} Euro`, 488.1, 627.3, 64.6),
    it("Neuer Saldo", 311.7, 615),
    it(`${closing} Euro`, 482.1, 615, 70.6),
    it("Valuta", 70.8, 450),
  ];
}

function tx(y, date, type, party, amount, purpose = []) {
  const items = [
    it(date, 70.8, y, 50.9),
    it(type, 141.6, y, 50),
    it(party, 195, y, 80),
    it(amount, 553 - 30, y, 30),
    it(date, 70.8, y - 12, 50.9),
  ];
  purpose.forEach((p, i) => items.push(it(p, 141.6, y - 12 - 12.5 * i, 100)));
  return items;
}

const noise = [it("34GKKA0000000000_T", 28.2, 70.8), it("Seite 1 von 2", 506.7, 566.4)];

test("parseAmount handles German number formats", () => {
  assert.equal(parseAmount("-2.148,29"), -214829);
  assert.equal(parseAmount("547,31"), 54731);
  assert.equal(parseAmount("-0,12"), -12);
  assert.equal(parseAmount("49.211,41"), 4921141);
  assert.throws(() => parseAmount("12.5"));
});

test("parseDate converts to ISO", () => {
  assert.equal(parseDate("02.11.2026"), "2026-11-02");
  assert.equal(parseDate("hello"), null);
});

test("parses transactions, header and passes the balance check", () => {
  const page1 = {
    items: [
      ...header(),
      ...tx(400, "02.03.2027", "Lastschrift", "Beispiel Markt", "-12,50", ["Einkauf", "Referenz: ABC"]),
      ...tx(340, "03.03.2027", "Gutschrift", "Beispiel Firma", "5,00", ["Erstattung"]),
      ...noise,
    ],
  };
  const page2 = {
    items: [
      it("Valuta", 70.8, 650),
      ...tx(600, "04.03.2027", "Lastschrift", "Beispiel Strom", "-14,00", ["Abschlag"]),
      it("Neuer Saldo", 70.8, 400),
      it("78,50", 500, 400, 30),
    ],
  };
  const s = parseStatement([page1, page2]);
  assert.equal(s.month, "2027-03");
  assert.equal(s.statementNo, 3);
  assert.equal(s.openingCents, 10000);
  assert.equal(s.closingCents, 7850);
  assert.equal(s.transactions.length, 3);
  assert.deepEqual(
    s.transactions.map((t) => t.amountCents),
    [-1250, 500, -1400],
  );
  assert.equal(s.transactions[0].counterparty, "Beispiel Markt");
  assert.equal(s.transactions[0].type, "Lastschrift");
  assert.equal(s.transactions[0].valueDate, "2027-03-02");
  assert.deepEqual(s.transactions[0].purpose, ["Einkauf", "Referenz: ABC"]);
  assert.equal(s.check.ok, true);
  assert.equal(s.check.differenceCents, 0);
});

test("a credit without minus sign stays positive", () => {
  const s = parseStatement([
    { items: [...header("Kontoauszug März 2027", "0,00", "10,00"), ...tx(400, "02.03.2027", "Bezuege", "Beispiel Amt", "10,00")] },
  ]);
  assert.equal(s.transactions[0].amountCents, 1000);
  assert.equal(s.check.ok, true);
});

test("flags a balance mismatch instead of accepting it", () => {
  const s = parseStatement([
    { items: [...header("Kontoauszug März 2027", "100,00", "50,00"), ...tx(400, "02.03.2027", "Lastschrift", "Beispiel", "-10,00")] },
  ]);
  assert.equal(s.check.ok, false);
  assert.equal(s.check.differenceCents, 4000);
});

test("ignores page noise and text outside the table", () => {
  const s = parseStatement([
    { items: [...header(), ...tx(400, "02.03.2027", "Lastschrift", "Beispiel", "-21,50"), ...noise] },
  ]);
  assert.equal(s.transactions.length, 1);
});

test("a date inside the purpose text does not start a transaction", () => {
  const items = [
    ...header("Kontoauszug März 2027", "100,00", "90,00"),
    ...tx(400, "02.03.2027", "Lastschrift", "Beispiel", "-10,00", []),
    it("ZINSEN 30.03.2027 10,00", 141.6, 376, 120),
  ];
  const s = parseStatement([{ items }]);
  assert.equal(s.transactions.length, 1);
  assert.equal(s.check.ok, true);
});

test("rejects a document without statement header", () => {
  assert.throws(() => parseStatement([{ items: [it("irgendein Text", 70, 700)] }]), /Kopfdaten/);
});

test("result never contains header identity fields", () => {
  const s = parseStatement([{ items: [...header(), ...tx(400, "02.03.2027", "Lastschrift", "Beispiel", "-21,50")] }]);
  const json = JSON.stringify(s);
  assert.equal(json.includes("Girokonto Nummer"), false);
});
