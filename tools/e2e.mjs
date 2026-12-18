// Local end-to-end check with the installed Chrome. Usage: node tools/e2e.mjs <pdf> [<pdf> ...]
// Serves the app on 127.0.0.1 only. Prints aggregates, never names or counterparties.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^[/\\]+/, "") || "index.html";
    if (p.includes("..") || p.startsWith("local") || p.startsWith("node_modules")) throw new Error("blocked");
    const body = await readFile(join(root, p));
    res.writeHead(200, { "content-type": MIME[extname(p)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const pdfs = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })).newPage();
const problems = [];
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("dialog", (d) => d.accept());

const step = (name) => console.log(`- ${name}`);
const text = async (sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, " ");

await page.goto(base);
step("Tresor anlegen");
await page.getByLabel("Passphrase", { exact: true }).fill("test-passphrase-1234");
await page.getByLabel("Passphrase wiederholen").fill("test-passphrase-1234");
await page.getByRole("button", { name: "Tresor anlegen" }).click();
await page.getByText("Noch keine Daten").waitFor();

step("Persönliche Regeln aus local/personal.json laden (Einstellungen)");
await page.getByRole("button", { name: "Einstellungen" }).click();
await page.getByLabel("Regeldatei auswählen").setInputFiles(join(root, "local", "personal.json"));
await page.getByRole("button", { name: "Regeln laden" }).click();
await page.getByText("Regeln geladen").waitFor();
console.log("   ", await text(".ok"));

for (const pdf of pdfs) {
  step(`Import ${pdf.split(/[\\/]/).pop().replace(/\d{8}/, "YYYYMMDD")}`);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Kontoauszug als PDF auswählen").setInputFiles(pdf);
  await page.getByText("Bilanzprüfung bestanden").waitFor({ timeout: 60000 });
  console.log("   ", await text(".card h2"), "|", (await text(".ok")));
  await page.getByRole("button", { name: "Importieren" }).click();
  await page.getByText("Regelmäßige Ausgaben nach Kategorie").waitFor();
}

step("Monatsübersicht");
console.log("   ", await text(".sub"));
for (const k of await page.locator(".kpi").all()) console.log("   ", (await k.innerText()).replace(/\s+/g, " "));
console.log("    unklare Buchungen sichtbar:", await page.getByText("Unklare Buchungen").count());
{
  const cats = page.locator("details.cat");
  const n = await cats.count();
  await cats.first().locator("summary").click();
  const rows = await cats.first().locator("tr").count();
  console.log(`    Kategorien aufklappbar: ${n} | Buchungen in der ersten: ${rows - 1}`);
}

await page.screenshot({ path: join(root, "local", "shot-monat.png"), fullPage: true });

step("Trend");
await page.getByRole("button", { name: "Trend" }).click();
await page.getByText("Einnahmen und Ausgaben pro Monat").waitFor();
console.log("   ", await text(".sub"), "| Diagramm-Balken:", await page.locator("svg.chart rect").count());
await page.screenshot({ path: join(root, "local", "shot-trend.png"), fullPage: true });

step("Veränderungen");
await page.getByRole("button", { name: "Veränderungen" }).click();
await page.getByText("Neue wiederkehrende Zahlungen").waitFor();
console.log("   ", await text(".sub"));
await page.screenshot({ path: join(root, "local", "shot-aenderungen.png"), fullPage: true });

step("Sperren und Entsperren (Daten bleiben verschlüsselt erhalten)");
await page.getByRole("button", { name: "Einstellungen" }).click();
await page.getByRole("button", { name: "Jetzt sperren" }).click();
await page.getByRole("button", { name: "Entsperren" }).waitFor();
await page.getByLabel("Passphrase").fill("falsche-passphrase");
await page.getByRole("button", { name: "Entsperren" }).click();
await page.getByText("Passphrase falsch").waitFor();
await page.getByLabel("Passphrase").fill("test-passphrase-1234");
await page.getByRole("button", { name: "Entsperren" }).click();
await page.getByText("Regelmäßige Ausgaben nach Kategorie").waitFor();

step("Gespeicherte Daten enthalten keinen Klartext");
const stored = await page.evaluate(
  () => new Promise((resolve) => {
    const req = indexedDB.open("household-overview", 1);
    req.onsuccess = () => {
      const g = req.result.transaction("vault").objectStore("vault").get("main");
      g.onsuccess = () => resolve(JSON.stringify(g.result));
    };
  }),
);
console.log("    Klartext 'Lastschrift' im Speicher:", stored.includes("Lastschrift"), "| Felder:", Object.keys(JSON.parse(stored)).join(","));

step("Backup erstellen und in zweitem Browserprofil einspielen");
await page.getByRole("button", { name: "Einstellungen" }).click();
const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Backup erstellen" }).click()]);
const backupPath = join(root, "local", "e2e-backup.hob");
await download.saveAs(backupPath);

const page2 = await (await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })).newPage();
page2.on("pageerror", (e) => problems.push(`page2 pageerror: ${e.message}`));
await page2.goto(base);
await page2.getByLabel("Passphrase", { exact: true }).fill("zweites-geraet-5678");
await page2.getByLabel("Passphrase wiederholen").fill("zweites-geraet-5678");
await page2.getByRole("button", { name: "Tresor anlegen" }).click();
await page2.getByRole("button", { name: "Einstellungen" }).click();
await page2.getByLabel("Backup-Datei auswählen").setInputFiles(backupPath);
await page2.getByLabel("Passphrase des Backups").fill("test-passphrase-1234");
await page2.getByRole("button", { name: "Zusammenführen" }).click();
await page2.getByText("Backup zusammengeführt").waitFor();
await page2.getByRole("button", { name: "Trend" }).click();
await page2.getByText("Einnahmen und Ausgaben pro Monat").waitFor();
console.log("    Zweites Gerät zeigt Trend:", await page2.locator("svg.chart rect").count(), "Balken");

await browser.close();
server.close();
console.log(problems.length ? `\nKonsole/Fehler:\n${problems.join("\n")}` : "\nKeine Konsolenfehler.");
