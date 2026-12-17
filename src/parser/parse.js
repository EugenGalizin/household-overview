// Pure parser for ING Girokonto statements.
// Input: positioned text items per page (see extract.js). Output: statement object.
// Name, address, IBAN, BIC and account number are never read or returned.

const MONTHS = {
  Januar: 1, Februar: 2, "März": 3, April: 4, Mai: 5, Juni: 6,
  Juli: 7, August: 8, September: 9, Oktober: 10, November: 11, Dezember: 12,
};

const DATE_RE = /^(\d{2})\.(\d{2})\.(\d{4})$/;
const AMOUNT_RE = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$/;
const BALANCE_NUM = "(-?\\d{1,3}(?:\\.\\d{3})*,\\d{2})";

// Layout constants (PDF points, A4). Derived from the ING statement layout.
const DATE_COLUMN_MAX_X = 100; // booking/value dates start at x ~70.8
const TEXT_COLUMN_MIN_X = 130; // type and purpose start at x ~141.6
const AMOUNT_RIGHT_EDGE_MIN = 520; // amounts are right-aligned at x ~553
const CONTENT_MIN_X = 60; // excludes the vertical statement id at x ~28
const CONTENT_MIN_Y = 60; // excludes the legal footer
const LINE_TOLERANCE = 1.0;

/** "-2.148,29" -> -214829 (integer cents). */
export function parseAmount(text) {
  if (!AMOUNT_RE.test(text)) throw new Error("invalid amount");
  const negative = text.startsWith("-");
  const digits = text.replace("-", "").replace(/\./g, "").replace(",", "");
  const cents = Number.parseInt(digits, 10);
  return negative ? -cents : cents;
}

/** "30.11.2026" -> "2026-11-30". Returns null when the text is not a date. */
export function parseDate(text) {
  const m = DATE_RE.exec(text);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

function groupLines(items) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const item of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= LINE_TOLERANCE) {
      last.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }
  for (const line of lines) line.items.sort((a, b) => a.x - b.x);
  return lines;
}

const lineText = (line) => line.items.map((i) => i.str).join(" ");

function isAmountItem(item) {
  return AMOUNT_RE.test(item.str) && item.x + item.width >= AMOUNT_RIGHT_EDGE_MIN;
}

function isHeadLine(line) {
  const first = line.items[0];
  return (
    first.x < DATE_COLUMN_MAX_X &&
    DATE_RE.test(first.str) &&
    line.items.some(isAmountItem)
  );
}

function parseHeader(pages) {
  const text = groupLines(pages[0]?.items ?? []).map(lineText).join("\n");
  const month = new RegExp(`Kontoauszug\\s+(${Object.keys(MONTHS).join("|")})\\s+(\\d{4})`).exec(text);
  const opening = new RegExp(`Alter Saldo\\s+${BALANCE_NUM}\\s*Euro`).exec(text);
  const closing = new RegExp(`Neuer Saldo\\s+${BALANCE_NUM}\\s*Euro`).exec(text);
  const statementNo = /Auszugsnummer\s+(\d+)/.exec(text);
  const date = /Datum\s+(\d{2}\.\d{2}\.\d{4})/.exec(text);
  if (!month || !opening || !closing) {
    throw new Error("Kopfdaten des Kontoauszugs nicht gefunden (Monat, Alter Saldo, Neuer Saldo)");
  }
  const monthNo = MONTHS[month[1]];
  return {
    month: `${month[2]}-${String(monthNo).padStart(2, "0")}`,
    statementNo: statementNo ? Number(statementNo[1]) : null,
    date: date ? parseDate(date[1]) : null,
    openingCents: parseAmount(opening[1]),
    closingCents: parseAmount(closing[1]),
  };
}

function contentLines(page) {
  const heading = page.items.find((i) => i.str === "Valuta" && i.x < DATE_COLUMN_MAX_X);
  if (!heading) return [];
  const body = page.items.filter(
    (i) => i.y < heading.y - LINE_TOLERANCE && i.y > CONTENT_MIN_Y && i.x > CONTENT_MIN_X,
  );
  return groupLines(body);
}

/**
 * @param {{items: {str:string, x:number, y:number, width:number}[]}[]} pages
 */
export function parseStatement(pages) {
  const header = parseHeader(pages);
  const transactions = [];
  let current = null;
  let finished = false;
  let footerClosingCents = null;

  for (const page of pages) {
    if (finished) break;
    for (const line of contentLines(page)) {
      const text = lineText(line);
      const closing = new RegExp(`^Neuer Saldo\\s*${BALANCE_NUM}`).exec(text);
      if (closing) {
        footerClosingCents = parseAmount(closing[1]);
        finished = true;
        break;
      }
      if (isHeadLine(line)) {
        const amountItem = line.items.find(isAmountItem);
        const middle = line.items.filter(
          (i) => i !== line.items[0] && i !== amountItem && i.x >= TEXT_COLUMN_MIN_X,
        );
        current = {
          bookingDate: parseDate(line.items[0].str),
          valueDate: null,
          type: middle[0]?.str ?? "",
          counterparty: middle.slice(1).map((i) => i.str).join(" "),
          purpose: [],
          amountCents: parseAmount(amountItem.str),
        };
        transactions.push(current);
      } else if (current) {
        const first = line.items[0];
        if (current.valueDate === null && first.x < DATE_COLUMN_MAX_X && DATE_RE.test(first.str)) {
          current.valueDate = parseDate(first.str);
          const rest = line.items.slice(1).map((i) => i.str).join(" ");
          if (rest) current.purpose.push(rest);
        } else {
          current.purpose.push(text);
        }
      }
    }
  }

  const sumCents = transactions.reduce((s, t) => s + t.amountCents, 0);
  const expectedCents = header.closingCents - header.openingCents;
  const warnings = [];
  if (footerClosingCents !== null && footerClosingCents !== header.closingCents) {
    warnings.push("Neuer Saldo in Kopf und Fuß des Auszugs unterscheidet sich");
  }
  if (transactions.length === 0) warnings.push("Keine Buchungen gefunden");

  return {
    ...header,
    transactions,
    check: {
      sumCents,
      expectedCents,
      differenceCents: sumCents - expectedCents,
      ok: sumCents === expectedCents && warnings.length === 0,
    },
    warnings,
  };
}
