// Trend (income/expenses per month, balance, category development) and Veränderungen (month-over-month).

import { h, card, kpi, table, fmtEur, fmtNum, fmtPct, monthLabel, monthShort, signClass } from "./dom.js";
import { trendSeries, compareMonths } from "../analysis.js";

const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const k of kids) if (k !== null) el.append(k instanceof Node ? k : document.createTextNode(k));
  return el;
}

/** Grouped bar chart: income (green) and expenses (blue) per month, plus a text label per month. */
function incomeExpenseChart(series) {
  const W = 640, H = 220, padL = 8, padB = 28, padT = 10;
  const max = Math.max(1, ...series.flatMap((s) => [s.incomeCents, s.expensesCents]));
  const slot = (W - padL) / series.length;
  const barW = Math.min(36, slot / 2.6);
  const y = (c) => padT + (H - padT - padB) * (1 - Math.max(0, c) / max);
  const root = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Einnahmen und Ausgaben pro Monat" });
  root.append(svg("line", { class: "grid-line", x1: padL, x2: W, y1: H - padB, y2: H - padB }));
  series.forEach((s, i) => {
    const cx = padL + slot * i + slot / 2;
    root.append(
      svg("rect", { class: "inc", x: cx - barW - 1, y: y(s.incomeCents), width: barW, height: H - padB - y(s.incomeCents), rx: 3 }),
      svg("rect", { class: "exp", x: cx + 1, y: y(s.expensesCents), width: barW, height: H - padB - y(s.expensesCents), rx: 3 }),
      svg("text", { x: cx, y: H - 10, "text-anchor": "middle" }, monthShort(s.month)),
    );
  });
  return root;
}

export function renderTrend(analyzed) {
  if (analyzed.length < 2) {
    return h("div", { class: "card empty" }, "Für Trends werden mindestens zwei Monate benötigt. Importiere weitere Kontoauszüge.");
  }
  const series = trendSeries(analyzed);
  const avg = (f) => Math.round(series.reduce((a, s) => a + f(s), 0) / series.length);
  const last = series[series.length - 1];

  const categories = [...new Set(analyzed.flatMap((a) => Object.keys(a.summary.byCategory)))];
  const catRows = categories
    .map((c) => ({ c, values: analyzed.map((a) => a.summary.byCategory[c] ?? 0) }))
    .sort((a, b) => Math.abs(b.values.reduce((x, y) => x + y, 0)) - Math.abs(a.values.reduce((x, y) => x + y, 0)));

  return h(
    "div",
    {},
    h("div", { class: "sub" }, `${analyzed.length} Monate · ${monthLabel(series[0].month)} bis ${monthLabel(last.month)}`),
    h(
      "div",
      { class: "grid kpis" },
      kpi("Ø Einnahmen", avg((s) => s.incomeCents), "regelmäßig, pro Monat"),
      kpi("Ø Ausgaben", avg((s) => s.expensesCents), "regelmäßig, pro Monat"),
      kpi("Ø Saldo", avg((s) => s.balanceCents), "Einnahmen minus Ausgaben", { signed: true }),
      kpi("Kontostand", last.closingCents, `Ende ${monthLabel(last.month)}`),
    ),
    card(
      "Einnahmen und Ausgaben pro Monat",
      incomeExpenseChart(series),
      h("div", { class: "legend" }, h("span", {}, h("i", { class: "inc" }), "Einnahmen"), h("span", {}, h("i", { class: "exp" }), "Ausgaben")),
    ),
    card(
      "Monatsvergleich",
      h(
        "div",
        { class: "scroll" },
        table(
          ["Monat", "Einnahmen", "Ausgaben", "Saldo", "Kontostand"],
          series.map((s) => [monthLabel(s.month), fmtNum(s.incomeCents), fmtNum(s.expensesCents), h("span", { class: signClass(s.balanceCents) }, fmtNum(s.balanceCents)), fmtNum(s.closingCents)]),
        ),
      ),
    ),
    card(
      "Kategorien im Zeitverlauf",
      h(
        "div",
        { class: "scroll" },
        table(["Kategorie", ...analyzed.map((a) => monthShort(a.month))], catRows.map((r) => [r.c, ...r.values.map((v) => (v === 0 ? "–" : fmtNum(v)))])),
      ),
    ),
  );
}

function deltaCell(row) {
  // For expenses an increase is bad (red); for income an increase is good (green).
  const bad = row.kind === "expense" ? row.deltaCents > 0 : row.deltaCents < 0;
  const cls = row.deltaCents === 0 ? "" : bad ? "neg" : "pos";
  const sign = row.deltaCents > 0 ? "+" : "";
  return h("span", { class: cls }, `${sign}${fmtNum(row.deltaCents)}`);
}

export function renderChanges(prev, cur) {
  if (!prev) return h("div", { class: "card empty" }, "Für Veränderungen wird ein Vormonat benötigt.");
  const c = compareMonths(prev, cur);
  const k = c.kpis;
  const rowsFor = (kind) => c.rows.filter((r) => r.kind === kind && (r.prevCents !== 0 || r.curCents !== 0));
  const catTable = (rows) =>
    h("div", { class: "scroll" }, table(["Kategorie", monthShort(prev.month), monthShort(cur.month), "Änderung", "%"], rows.map((r) => [r.category, fmtNum(r.prevCents), fmtNum(r.curCents), deltaCell(r), fmtPct(r.deltaPct)]), 1));
  const list = (items) => (items.length ? table(["Zahlung", "Betrag"], items.map((i) => [i.name, fmtNum(i.cents)])) : h("div", { class: "foot" }, "Keine."));

  const kpiCard = (label, v, good) => {
    const delta = v.delta;
    const bad = good ? delta < 0 : delta > 0;
    return h("div", { class: "card kpi" }, h("div", { class: "label" }, label), h("div", { class: "value" }, fmtEur(v.cur)), h("div", { class: `note ${delta === 0 ? "" : bad ? "neg" : "pos"}` }, `${delta > 0 ? "+" : ""}${fmtEur(delta)} zum Vormonat`));
  };

  return h(
    "div",
    {},
    h("div", { class: "sub" }, `${monthLabel(cur.month)} im Vergleich zu ${monthLabel(prev.month)}`),
    h("div", { class: "grid kpis" }, kpiCard("Einnahmen", k.income, true), kpiCard("Ausgaben", k.expenses, false), kpiCard("Saldo", k.balance, true)),
    card("Ausgaben nach Kategorie", catTable(rowsFor("expense"))),
    card("Einnahmen nach Kategorie", catTable(rowsFor("income"))),
    h(
      "div",
      { class: "grid two" },
      card("Neue wiederkehrende Zahlungen", list(c.recurring.added)),
      card("Weggefallene wiederkehrende Zahlungen", list(c.recurring.missing)),
    ),
    h("div", { class: "foot" }, "Wiederkehrend sind Lastschriften mit Mandat, Daueraufträge und Gehalt. Eigenüberträge, Projekte und Durchlaufposten sind ausgenommen."),
  );
}
