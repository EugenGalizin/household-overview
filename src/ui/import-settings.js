// Import (PDF -> preview -> save) and Einstellungen (holder names, rules, backup, passcode, erase).

import { h, card, table, fmtEur, fmtNum, fmtDate, monthLabel } from "./dom.js";
import { parsePdfFile, toMonthRecord, suggestFlips, flipSign, continuityWarnings } from "../importer.js";
import { saveTextFile, readTextFile } from "./actions.js";
import { mergeVaults, cleanSettings } from "../db/vault.js";
import { exportBackup, readBackup, eraseAll } from "../db/store.js";

function errorMessage(e) {
  return e instanceof Error ? e.message : "Unbekannter Fehler";
}

export function renderImport(ctx) {
  const box = h("div", {});
  const input = h("input", { type: "file", accept: "application/pdf,.pdf", "aria-label": "Kontoauszug als PDF auswählen" });

  const showPreview = (s) => {
    const key = s.month;
    const exists = Boolean(ctx.vault.months[key]);
    const warnings = [...s.warnings, ...continuityWarnings(ctx.vault, key, s)];
    const flips = suggestFlips(s);
    const hasBalance = s.check.ok;
    box.replaceChildren(
      card(
        `${monthLabel(key)} · Auszug ${s.statementNo ?? "–"}`,
        h("div", {}, `Alter Saldo ${fmtEur(s.openingCents)} → Neuer Saldo ${fmtEur(s.closingCents)} · ${s.transactions.length} Buchungen`),
        hasBalance
          ? h("div", { class: "ok" }, "Bilanzprüfung bestanden: Alter Saldo + Summe der Buchungen = Neuer Saldo.")
          : h("div", { class: "warn" }, `Bilanzprüfung fehlgeschlagen: Differenz ${fmtEur(s.check.differenceCents)}. Die Daten sind möglicherweise unvollständig oder ein Vorzeichen ist falsch erkannt.`),
        warnings.map((w) => h("div", { class: "warn" }, w)),
        flips.length
          ? h(
              "div",
              {},
              h("div", { class: "flag" }, "Eine einzelne Buchung mit umgekehrtem Vorzeichen würde die Bilanz herstellen. Prüfe sie gegen das PDF:"),
              table(
                ["Datum", "Gegenpartei", "Betrag", ""],
                flips.map((i) => {
                  const t = s.transactions[i];
                  return [fmtDate(t.bookingDate), t.counterparty, fmtNum(t.amountCents), h("button", { class: "btn small secondary", type: "button", onclick: () => { flipSign(s, i); showPreview(s); } }, "Vorzeichen umkehren")];
                }),
                2,
              ),
            )
          : null,
        exists ? h("div", { class: "flag" }, "Dieser Monat ist bereits vorhanden und wird ersetzt.") : null,
        h(
          "div",
          { class: "inline" },
          h("button", { class: "btn", type: "button", disabled: !hasBalance, onclick: () => ctx.mutate((v) => { v.months[key] = toMonthRecord(s); }, { goto: "monat", month: key }) }, "Importieren"),
          h("button", { class: "btn secondary", type: "button", onclick: () => box.replaceChildren() }, "Verwerfen"),
        ),
        hasBalance ? null : h("div", { class: "foot" }, "Ohne bestandene Bilanzprüfung wird nicht importiert."),
      ),
    );
  };

  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    box.replaceChildren(h("div", { class: "card empty" }, "PDF wird auf diesem Gerät gelesen …"));
    try {
      showPreview(await parsePdfFile(file));
    } catch (e) {
      box.replaceChildren(h("div", { class: "card" }, h("div", { class: "warn" }, `Import fehlgeschlagen: ${errorMessage(e)}`)));
    } finally {
      input.value = "";
    }
  });

  return h(
    "div",
    {},
    card(
      "Kontoauszug importieren",
      h("div", {}, "Wähle einen ING-Kontoauszug als PDF. Er wird ausschließlich auf diesem Gerät gelesen. Name, Adresse, IBAN und Kontonummer werden nicht gespeichert."),
      h("div", { class: "field" }, input),
    ),
    box,
  );
}

// The settings view is re-rendered after every change, so messages go to the element that is currently shown.
let liveStatus = null;

export function renderSettings(ctx) {
  const status = h("div", {});
  liveStatus = status;
  const say = (text, kind = "ok") => liveStatus?.replaceChildren(h("div", { class: kind }, text));
  const guard = (fn) => async () => {
    try {
      await fn();
    } catch (e) {
      say(errorMessage(e), "warn");
    }
  };

  const names = h("input", { type: "text", value: ctx.vault.settings.holderNames.join(", "), "aria-label": "Namen der Kontoinhaber", placeholder: "Vorname Nachname, Vorname Nachname", autocomplete: "off" });
  const saveNames = guard(async () => {
    const list = names.value.split(",").map((s) => s.trim()).filter(Boolean);
    const clean = cleanSettings({ ...ctx.vault.settings, holderNames: list });
    await ctx.mutate((v) => { v.settings.holderNames = clean.holderNames; }, { stay: true });
    say("Namen gespeichert.");
  });

  const backupPass = h("input", { type: "password", autocomplete: "new-password", "aria-label": "Passphrase des Backups" });
  const doExport = guard(async () => {
    const text = await exportBackup(ctx.vault);
    await saveTextFile(`haushalt-backup-${new Date().toISOString().slice(0, 10)}.hob`, text);
    say("Backup erstellt. Es ist mit deiner aktuellen Passphrase verschlüsselt.");
  });

  const restoreFile = h("input", { type: "file", accept: ".hob,application/json", "aria-label": "Backup-Datei auswählen" });
  const doImport = guard(async () => {
    const file = restoreFile.files?.[0];
    if (!file) throw new Error("Bitte eine Backup-Datei auswählen.");
    if (!backupPass.value) throw new Error("Bitte die Passphrase des Backups eingeben.");
    const incoming = await readBackup(await readTextFile(file), backupPass.value);
    await ctx.mutate((v) => {
      const merged = mergeVaults(v, incoming);
      v.settings = merged.settings;
      v.months = merged.months;
    }, { stay: true });
    restoreFile.value = "";
    backupPass.value = "";
    say(`Backup zusammengeführt: ${Object.keys(incoming.months).length} Monate gelesen.`);
  });

  const rulesFile = h("input", { type: "file", accept: ".json,application/json", "aria-label": "Regeldatei auswählen" });
  const readRulesFile = async () => {
    const file = rulesFile.files?.[0];
    if (!file) throw new Error("Bitte eine Regeldatei auswählen.");
    let parsed;
    try {
      parsed = JSON.parse(await readTextFile(file));
    } catch {
      throw new Error("Die Datei ist keine gültige JSON-Datei.");
    }
    return cleanSettings(parsed);
  };
  const doLoadRules = guard(async () => {
    const incoming = await readRulesFile();
    await ctx.mutate((v) => {
      const merged = mergeVaults(v, { version: 1, settings: incoming, months: {} });
      v.settings = merged.settings;
    }, { stay: true });
    rulesFile.value = "";
    say(`Regeln geladen: ${incoming.rules.length} Regeln, ${incoming.splits.length} Aufteilungen, ${incoming.holderNames.length} Namen.`);
  });
  // Merging keeps old rules in front, so changed rules never win. Replacing swaps rules and splits for the file's.
  const doReplaceRules = guard(async () => {
    const incoming = await readRulesFile();
    if (!window.confirm("Alle vorhandenen Regeln und Aufteilungen durch die Datei ersetzen? Eigene Regeln, die nicht in der Datei stehen, gehen verloren.")) return;
    await ctx.mutate((v) => {
      v.settings.rules = incoming.rules;
      v.settings.splits = incoming.splits;
      for (const n of incoming.holderNames) if (!v.settings.holderNames.includes(n)) v.settings.holderNames.push(n);
    }, { stay: true });
    rulesFile.value = "";
    say(`Regeln ersetzt: ${incoming.rules.length} Regeln, ${incoming.splits.length} Aufteilungen.`);
  });

  const ruleRows = ctx.vault.settings.rules.map((r, i) => [
    r.category + (r.flag ? ` (${r.flag})` : "") + (r.project ? ` · ${r.project}` : ""),
    [r.type, ...(r.any ?? [])].filter(Boolean).join(", "),
    h("button", { class: "btn small secondary", type: "button", onclick: () => ctx.mutate((v) => { v.settings.rules.splice(i, 1); }, { stay: true }) }, "Löschen"),
  ]);

  const doErase = guard(async () => {
    if (!window.confirm("Wirklich alle Daten auf diesem Gerät löschen? Das kann nicht rückgängig gemacht werden.")) return;
    await eraseAll();
    window.location.reload();
  });

  return h(
    "div",
    {},
    card(
      "Kontoinhaber",
      h("div", { class: "foot" }, "Damit erkennt die App Überweisungen von euch selbst (Eigenübertrag). Die Namen bleiben auf diesem Gerät und im verschlüsselten Backup."),
      h("div", { class: "field" }, names),
      h("button", { class: "btn", type: "button", onclick: saveNames }, "Speichern"),
    ),
    card(
      "Backup und Abgleich zwischen zwei Geräten",
      h("div", { class: "foot" }, "Das Backup ist mit deiner Passphrase verschlüsselt. Teile es per AirDrop oder Dateien. Auf dem anderen Gerät wählst du die Datei und gibst die Passphrase ein, mit der sie erstellt wurde."),
      h("div", { class: "inline" }, h("button", { class: "btn", type: "button", onclick: doExport }, "Backup erstellen")),
      h("h2", { class: "spaced" }, "Backup einspielen"),
      h("div", { class: "field" }, restoreFile),
      h("div", { class: "field" }, h("label", {}, "Passphrase des Backups"), backupPass),
      h("button", { class: "btn secondary", type: "button", onclick: doImport }, "Zusammenführen"),
    ),
    card(
      `Eigene Regeln (${ctx.vault.settings.rules.length})`,
      ruleRows.length ? h("div", { class: "scroll" }, table(["Kategorie", "Erkennung", ""], ruleRows, 2)) : h("div", { class: "foot" }, "Noch keine. Regeln entstehen, wenn du unklare Buchungen einer Kategorie zuordnest."),
      h("h2", { class: "spaced" }, "Regeldatei laden"),
      h("div", { class: "foot" }, "Optional: eine JSON-Datei mit Namen, Regeln und Aufteilungen. Sie wird nur auf diesem Gerät gelesen und mit den vorhandenen Regeln zusammengeführt."),
      h("div", { class: "field" }, rulesFile),
      h("div", { class: "inline" }, h("button", { class: "btn secondary", type: "button", onclick: doLoadRules }, "Regeln laden"), h("button", { class: "btn secondary", type: "button", onclick: doReplaceRules }, "Regeln ersetzen")),
    ),
    card(
      "Sperren und Löschen",
      h("div", { class: "inline" }, h("button", { class: "btn secondary", type: "button", onclick: () => ctx.lock() }, "Jetzt sperren"), h("button", { class: "btn danger", type: "button", onclick: doErase }, "Alle Daten löschen")),
      h("div", { class: "foot" }, "Die App sperrt sich nach 5 Minuten Inaktivität. Ohne Passphrase gibt es keine Wiederherstellung."),
    ),
    status,
  );
}
