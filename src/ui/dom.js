// Formatting and DOM helpers. All dynamic text is inserted with textContent; no innerHTML anywhere.

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const num = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTH_NAMES = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

export const fmtEur = (cents) => eur.format(cents / 100);
export const fmtNum = (cents) => num.format(cents / 100);
export const fmtPct = (r) => (r === null ? "neu" : `${r >= 0 ? "+" : ""}${Math.round(r * 100)} %`);
export const monthLabel = (key) => `${MONTH_NAMES[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
export const monthShort = (key) => `${MONTH_NAMES[Number(key.slice(5, 7)) - 1].slice(0, 3)} ${key.slice(2, 4)}`;
export const fmtDate = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
export const signClass = (cents) => (cents < 0 ? "neg" : cents > 0 ? "pos" : "");

/** h("div", {class: "card"}, "text", childNode, ...) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const clear = (el) => el.replaceChildren();

/** Horizontal bar row: name, track with bar (width via CSS custom property), amount. */
export function barRow(name, cents, maxCents, { wide = false, tone = "", pct = null } = {}) {
  const width = maxCents > 0 ? Math.max(0, Math.min(100, (Math.abs(cents) / maxCents) * 100)) : 0;
  const bar = h("div", { class: `bar ${tone}` });
  bar.style.width = `${width.toFixed(1)}%`;
  return h(
    "div",
    { class: `row${wide ? " wide" : ""}` },
    h("div", { class: "name", title: name }, name),
    h("div", { class: "track" }, bar),
    h("div", { class: "amt" }, fmtNum(cents), pct === null ? null : h("span", { class: "pct" }, ` ${pct}`)),
  );
}

export const card = (title, ...body) => h("div", { class: "card" }, title ? h("h2", {}, title) : null, ...body);

export function kpi(label, cents, note, { signed = false } = {}) {
  return h(
    "div",
    { class: "card kpi" },
    h("div", { class: "label" }, label),
    h("div", { class: `value ${signed ? signClass(cents) : ""}` }, fmtEur(cents)),
    h("div", { class: "note" }, note),
  );
}

export function table(headers, rows, rightFrom = 1) {
  return h(
    "table",
    {},
    h("tr", {}, headers.map((t, i) => h("th", { class: i >= rightFrom ? "r" : "" }, t))),
    rows.map((cells) => h("tr", {}, cells.map((c, i) => h("td", { class: i >= rightFrom ? "r" : "" }, c)))),
  );
}
