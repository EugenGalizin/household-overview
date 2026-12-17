# Haushaltsübersicht

Private PWA für zwei Personen: ING-Kontoauszüge (PDF) werden **auf dem Gerät** gelesen und als Monatsübersicht, Trend und Veränderungen dargestellt. Es gibt keinen Server und keine Cloud. GitHub Pages liefert nur den App-Code aus.

## Datenschutz

- PDFs und Auswertungen verlassen das Gerät nicht.
- Name, Adresse, IBAN und Kontonummer aus dem Kontoauszug werden **nicht gespeichert**.
- Die Daten liegen verschlüsselt in IndexedDB (AES-256-GCM, Schlüssel per PBKDF2-SHA256 mit 600.000 Iterationen aus der Passphrase). Ohne Passphrase gibt es keine Wiederherstellung.
- Backups sind mit derselben Technik verschlüsselt. Content-Security-Policy: `default-src 'self'`.
- Dieses Repository enthält keine Kontodaten. `.gitignore` schließt `*.pdf`, Backups und `local/` aus.

## Persönliche Regeln

Namen der Kontoinhaber und persönliche Regeln (Arbeitgeber, Behörden, Projekte) gehören **nicht** ins Repository. Sie werden in der App unter *Einstellungen* eingetragen oder aus einer lokalen JSON-Datei geladen (Beispiel: `local/personal.json`, ist ignoriert). Sie reisen im verschlüsselten Backup mit.

```json
{
  "holderNames": ["Vorname Nachname"],
  "rules": [{ "category": "Gehalt", "any": ["arbeitgeber"] }],
  "splits": []
}
```

## Zwei Geräte abgleichen

*Einstellungen → Backup erstellen* → per AirDrop oder Dateien senden → auf dem anderen Gerät *Backup einspielen* (Passphrase des Backups eingeben). Monate und Regeln werden zusammengeführt.

## Entwicklung

```
npm ci --ignore-scripts
npm test
node tools/check-statement.mjs <pdf>      # Bilanzprüfung, nur Summen
node tools/e2e.mjs <pdf> [<pdf>...]       # Browsertest mit lokalem Chrome
```

Tests verwenden ausschließlich erfundene Daten. pdf.js ist unter `vendor/pdfjs/` eingecheckt (Version siehe `VERSION.txt`).

## Veröffentlichen (GitHub Pages)

1. Neues, eigenes Repository anlegen und diesen Ordner **ohne** `local/` hochladen.
2. *Settings → Pages → Source: GitHub Actions*.
3. Push auf `main` startet `.github/workflows/pages.yml` (Tests, Audit, Deployment).
4. Auf jedem iPhone die Seite in Safari öffnen → *Teilen → Zum Home-Bildschirm*.
