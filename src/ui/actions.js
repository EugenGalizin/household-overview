// UI helpers for category changes and file handling.

import { normalize } from "../rules/categorize.js";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "../rules/seed.js";
import { addUserRule } from "../db/vault.js";
import { h } from "./dom.js";

export const EIGEN = "@eigen";
export const DURCHLAUF = "@durchlauf";
export const PROJEKT = "@projekt";

/** Short, merchant-level key: digits (branch numbers) are dropped so one rule covers all branches. */
export function ruleKeyFor(tx) {
  const full = normalize(tx.counterparty || tx.purpose[0] || tx.type);
  const noDigits = full.replace(/\d+/g, "");
  return (noDigits.length >= 4 ? noDigits : full).slice(0, 60);
}

/** Saves a user rule so this and all future bookings of the same merchant are categorized the same way. */
export function applyChoice(vault, tx, choice) {
  const any = [ruleKeyFor(tx)];
  if (choice === EIGEN) addUserRule(vault, { category: "Eigenübertrag", any });
  else if (choice === PROJEKT) {
    const name = window.prompt("Name des Projekts (z. B. Umbau, Reise):")?.trim();
    if (!name) return;
    addUserRule(vault, { category: tx.amountCents > 0 ? "Sonstige Einnahmen" : "Sonstiges", project: name.slice(0, 80), any });
  } else if (choice === DURCHLAUF) {
    addUserRule(vault, { category: tx.amountCents > 0 ? "Sonstige Einnahmen" : "Sonstiges", flag: "durchlauf", any });
  } else addUserRule(vault, { category: choice, any });
}

export function categoryLabel(tx) {
  return tx.categorization.parts.map((p) => (p.flag === "projekt" ? `${p.project}` : p.flag === "durchlauf" ? "Durchlauf" : p.category)).join(" + ");
}

/** <select> with all categories; `current` is preselected when it is a plain category. */
export function categorySelect(current, onChoose) {
  const opt = (value, label) => h("option", { value, selected: value === current }, label ?? value);
  const sel = h(
    "select",
    { "aria-label": "Kategorie wählen", onchange: (e) => e.target.value && onChoose(e.target.value) },
    h("option", { value: "" }, "Kategorie wählen …"),
    h("optgroup", { label: "Ausgaben" }, EXPENSE_CATEGORIES.map((c) => opt(c))),
    h("optgroup", { label: "Einnahmen" }, INCOME_CATEGORIES.map((c) => opt(c))),
    h("optgroup", { label: "Nicht mitzählen" }, opt(EIGEN, "Eigenübertrag"), opt(DURCHLAUF, "Durchlaufposten"), opt(PROJEKT, "Projekt …")),
  );
  return sel;
}

/** Saves text as a file. Uses the share sheet when available (iOS), otherwise a download. */
export async function saveTextFile(name, text, mime = "application/json") {
  const file = new File([text], name, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e?.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const MAX_TEXT_BYTES = 40 * 1024 * 1024;
export async function readTextFile(file) {
  if (file.size > MAX_TEXT_BYTES) throw new Error("Die Datei ist zu groß.");
  return file.text();
}
