// Monatsübersicht: KPIs, categories, income, projects, unclear entries, all transactions.

import { h, card, kpi, barRow, table, fmtEur, fmtNum, fmtDate, monthLabel, signClass } from "./dom.js";
import { applyChoice, categorySelect, categoryLabel } from "./actions.js";
import { INCOME_CATEGORIES } from "../rules/seed.js";

const pct = (part, total) => (total > 0 ? (part / total < 0.01 ? "<1 %" : `${Math.round((part / total) * 100)} %`) : "");

function sorted(byCategory, wantIncome) {
  return Object.entries(byCategory)
    .filter(([c]) => INCOME_CATEGORIES.includes(c) === wantIncome)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

/** Regular (unflagged) bookings per category, largest first. Amounts have the same sign as the category total. */
function bookingsByCategory(transactions, kind) {
  const out = {};
  for (const t of transactions) {
    for (const p of t.categorization.parts) {
      if (p.flag || p.kind !== kind) continue;
      (out[p.category] ??= []).push({ t, cents: kind === "income" ? p.amountCents : -p.amountCents });
    }
  }
  for (const list of Object.values(out)) list.sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
  return out;
}

/** One expandable row per category: the bar row is the summary, the bookings are the body. */
function categoryCard(title, entries, total, tone, bookings) {
  const max = entries.length ? Math.abs(entries[0][1]) : 0;
  return card(
    title,
    entries.map(([name, cents]) =>
      h(
        "details",
        { class: "cat" },
        h("summary", {}, barRow(name, cents, max, { tone, pct: tone === "g" ? null : pct(cents, total) })),
        h(
          "div",
          { class: "scroll" },
          table(
            ["Datum", "Gegenpartei", "Betrag"],
            (bookings[name] ?? []).map(({ t, cents: c }) => [fmtDate(t.bookingDate), t.counterparty, fmtNum(c)]),
            2,
          ),
        ),
      ),
    ),
  );
}

export function renderMonth(a, ctx) {
  const s = a.summary;
  const expenses = sorted(s.byCategory, false);
  const income = sorted(s.byCategory, true);
  const projects = Object.entries(s.projects);

  const kpis = h(
    "div",
    { class: "grid kpis" },
    kpi("Kontostand", a.closingCents, `Ende ${monthLabel(a.month)}`),
    kpi("Regelmäßige Einnahmen", s.regularIncomeCents, "ohne Eigenüberträge und Projekte"),
    kpi("Regelmäßige Ausgaben", s.regularExpensesCents, "ohne Projekte"),
    kpi("Regelmäßiger Saldo", s.regularBalanceCents, "Einnahmen minus Ausgaben", { signed: true }),
  );

  const projectCard = projects.length
    ? card(
        "Projekte und Einmaleffekte",
        table(
          ["Projekt", "Betrag"],
          [...projects.map(([name, cents]) => [name, fmtNum(cents)]), ["Eigenüberträge", fmtNum(s.ownTransfersCents)]],
        ),
        h("div", { class: "foot" }, "Diese Posten sind nicht in den regelmäßigen Einnahmen und Ausgaben enthalten."),
      )
    : s.ownTransfersCents !== 0
      ? card("Eigenüberträge", table(["Posten", "Betrag"], [["Eigenüberträge", fmtNum(s.ownTransfersCents)]]))
      : null;

  const unclear = s.unclear.length
    ? card(
        `Unklare Buchungen (${s.unclear.length})`,
        h("div", { class: "flag" }, "Wähle eine Kategorie. Die Zuordnung wird als Regel gespeichert und gilt auch für künftige Auszüge."),
        h(
          "div",
          { class: "scroll" },
          table(
            ["Datum", "Gegenpartei", "Betrag", "Kategorie"],
            s.unclear.map((t) => [
              fmtDate(t.bookingDate),
              t.counterparty,
              h("span", { class: signClass(t.amountCents) }, fmtNum(t.amountCents)),
              categorySelect("", (choice) => ctx.mutate((v) => applyChoice(v, t, choice))),
            ]),
            2,
          ),
        ),
      )
    : null;

  const all = h(
    "details",
    {},
    h("summary", {}, `Alle Buchungen (${a.transactions.length})`),
    h(
      "div",
      { class: "scroll" },
      table(
        ["Datum", "Gegenpartei", "Kategorie", "Betrag"],
        a.transactions.map((t) => [fmtDate(t.bookingDate), t.counterparty, categoryLabel(t), h("span", { class: signClass(t.amountCents) }, fmtNum(t.amountCents))]),
        3,
      ),
    ),
  );

  return h(
    "div",
    {},
    h("div", { class: "sub" }, `${monthLabel(a.month)} · Auszug ${a.statementNo ?? "–"} · Saldo ${fmtEur(a.openingCents)} → ${fmtEur(a.closingCents)}`),
    kpis,
    unclear,
    h(
      "div",
      { class: "grid two" },
      categoryCard(`Regelmäßige Ausgaben nach Kategorie (${fmtEur(s.regularExpensesCents)})`, expenses, s.regularExpensesCents, "", bookingsByCategory(a.transactions, "expense")),
      h("div", {}, categoryCard(`Regelmäßige Einnahmen (${fmtEur(s.regularIncomeCents)})`, income, s.regularIncomeCents, "g", bookingsByCategory(a.transactions, "income")), projectCard),
    ),
    all,
    h(
      "div",
      { class: "foot" },
      "Kategorien werden aus Gegenpartei und Verwendungszweck abgeleitet und können von deiner Einordnung abweichen. Die Summe der Buchungen stimmt mit der Saldenänderung des Auszugs überein.",
    ),
  );
}
