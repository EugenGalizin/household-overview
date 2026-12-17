// App shell: lock screen, tabs, month selection, auto-lock. All data stays in the encrypted on-device vault.

import { h, clear, monthLabel } from "./ui/dom.js";
import { vaultExists, createVault, unlockVault, saveVault, lock as lockStore } from "./db/store.js";
import { analyzeAll } from "./analysis.js";
import { renderMonth } from "./ui/monat.js";
import { renderTrend, renderChanges } from "./ui/trend.js";
import { renderImport, renderSettings } from "./ui/import-settings.js";

const root = document.getElementById("app");
const AUTO_LOCK_MS = 5 * 60 * 1000;
const MIN_PASSPHRASE = 10;

const state = { vault: null, view: "monat", month: null, timer: null };

const TABS = [
  ["monat", "Monat"],
  ["trend", "Trend"],
  ["aenderungen", "Veränderungen"],
  ["import", "Import"],
  ["einstellungen", "Einstellungen"],
];

function resetTimer() {
  clearTimeout(state.timer);
  if (state.vault) state.timer = setTimeout(lock, AUTO_LOCK_MS);
}

function lock() {
  clearTimeout(state.timer);
  state.vault = null;
  state.month = null;
  lockStore();
  showLock();
}

/** Applies a change to the vault, persists it encrypted, and re-renders. */
async function mutate(fn, { goto, month } = {}) {
  fn(state.vault);
  await saveVault(state.vault);
  if (goto) state.view = goto;
  if (month) state.month = month;
  render();
}

const ctx = {
  get vault() {
    return state.vault;
  },
  mutate,
  lock,
};

function showLock() {
  clear(root);
  vaultExists().then((exists) => {
    const pass = h("input", { type: "password", autocomplete: exists ? "current-password" : "new-password", "aria-label": "Passphrase" });
    const pass2 = exists ? null : h("input", { type: "password", autocomplete: "new-password", "aria-label": "Passphrase wiederholen" });
    const msg = h("div", {});
    const submit = async () => {
      msg.replaceChildren();
      try {
        if (exists) {
          state.vault = await unlockVault(pass.value);
        } else {
          if (pass.value.length < MIN_PASSPHRASE) throw new Error(`Die Passphrase braucht mindestens ${MIN_PASSPHRASE} Zeichen.`);
          if (pass.value !== pass2.value) throw new Error("Die Passphrasen stimmen nicht überein.");
          state.vault = await createVault(pass.value);
        }
        pass.value = "";
        if (pass2) pass2.value = "";
        state.view = "monat";
        render();
      } catch (e) {
        msg.replaceChildren(h("div", { class: "warn" }, e instanceof Error ? e.message : "Fehler"));
      }
    };
    const form = h(
      "div",
      { class: "card lock" },
      h("h1", {}, "Haushaltsübersicht"),
      h("div", { class: "sub" }, exists ? "Passphrase eingeben, um die Daten zu entsperren." : "Lege eine Passphrase fest. Sie schützt alle Daten auf diesem Gerät. Es gibt keine Wiederherstellung, wenn sie verloren geht."),
      h("div", { class: "field" }, h("label", {}, "Passphrase"), pass),
      pass2 ? h("div", { class: "field" }, h("label", {}, "Passphrase wiederholen"), pass2) : null,
      h("button", { class: "btn", type: "button", onclick: submit }, exists ? "Entsperren" : "Tresor anlegen"),
      msg,
    );
    form.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
    root.replaceChildren(form);
    pass.focus();
  });
}

function monthPicker(keys) {
  const sel = h(
    "select",
    { "aria-label": "Monat wählen", onchange: (e) => { state.month = e.target.value; render(); } },
    [...keys].reverse().map((k) => h("option", { value: k, selected: k === state.month }, monthLabel(k))),
  );
  return sel;
}

function render() {
  resetTimer();
  const analyzed = analyzeAll(state.vault);
  const keys = analyzed.map((a) => a.month);
  if (!state.month || !keys.includes(state.month)) state.month = keys[keys.length - 1] ?? null;
  const idx = keys.indexOf(state.month);
  const current = idx >= 0 ? analyzed[idx] : null;

  const tabs = h(
    "div",
    { class: "tabs", role: "tablist" },
    TABS.map(([id, label]) => h("button", { class: "tab", type: "button", "aria-current": id === state.view ? "page" : false, onclick: () => { state.view = id; render(); } }, label)),
  );

  const needsMonth = state.view === "monat" || state.view === "aenderungen";
  const top = h("div", { class: "topbar" }, h("h1", {}, "Haushaltsübersicht"), h("div", { class: "spacer" }), needsMonth && keys.length ? monthPicker(keys) : null);

  let body;
  if (state.view === "import") body = renderImport(ctx);
  else if (state.view === "einstellungen") body = renderSettings(ctx);
  else if (state.view === "trend") body = renderTrend(analyzed);
  else if (!current) {
    body = h("div", { class: "card empty" }, "Noch keine Daten. Wechsle zu „Import“ und lade einen Kontoauszug als PDF.");
  } else if (state.view === "aenderungen") body = renderChanges(idx > 0 ? analyzed[idx - 1] : null, current);
  else body = renderMonth(current, ctx);

  const keep = window.scrollY;
  root.replaceChildren(h("div", { class: "wrap" }, top, tabs, body));
  window.scrollTo(0, keep);
}

for (const ev of ["pointerdown", "keydown", "touchstart"]) document.addEventListener(ev, () => state.vault && resetTimer(), { passive: true });
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state.vault) resetTimer();
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

showLock();
