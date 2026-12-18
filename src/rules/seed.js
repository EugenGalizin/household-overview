// Generic seed categories and rules. NO household-specific names belong here:
// this file is published. Personal rules (employer, local authorities, one-offs, people) are
// user rules stored on the device and shared via the encrypted backup.
//
// Matching text = normalized (lowercase, no whitespace) booking type + counterparty + purpose lines,
// without card boilerplate lines. Rules are checked in order, first match wins.
// Rule: { category, type?: normalized booking type, any?: [fragments], flag?: "projekt"|"durchlauf", project?: string }

export const EXPENSE_CATEGORIES = [
  "Kredite", "Wohnen", "Online-Shopping, Mode", "Lebensmittel", "Drogerie, Apotheke",
  "Sparen, Vorsorge", "Mobilität", "Restaurants, Snacks", "Haushalt, Garten",
  "Abos, Telefon", "Bargeld", "Freizeit", "Fix Nebenkosten Haus", "Kita", "Kindergarten/Kinder", "Reisen",
  "Versicherungen", "Bankgebühren", "Sonstiges",
];

export const INCOME_CATEGORIES = [
  "Gehalt", "Erstattungen", "Kindergeld", "Bezüge", "Vinted-Auszahlungen", "Sonstige Einnahmen",
];

export const UNCLEAR_CATEGORY = { expense: "Sonstiges", income: "Sonstige Einnahmen" };

export const SEED_RULES = [
  // --- income ---
  { category: "Gehalt", type: "gehalt/rente" },
  { category: "Bezüge", type: "bezuege" },
  { category: "Kindergeld", any: ["familienkasse"] },
  { category: "Vinted-Auszahlungen", any: ["mangopay"] },

  // --- fees ---
  { category: "Bankgebühren", type: "entgelt" },

  // --- subscriptions, phone (before Amazon, so Prime is not shopping) ---
  { category: "Abos, Telefon", any: ["amznprime", "cleverfit", "beat81", "freenet", "telekom", "nomadesim", "mindvideo", "netflix", "spotify"] },

  // --- fixed costs ---
  { category: "Kredite", any: ["ing-dibaag"] },
  { category: "Kita", any: ["kindertagesst", "essensgeld"] },
  { category: "Sparen, Vorsorge", any: ["wuestenrot", "bausparkasse"] },
  { category: "Versicherungen", any: ["huk-coburg", "cosmosdirekt", "versicherung", "kfz-steuer"] },
  { category: "Fix Nebenkosten Haus", any: ["e.on", "landratsamt", "rundfunk", "wasserversorgung", "stadtwerke", "abschlagstrom"] },
  { category: "Reisen", any: ["condor", "dertour", "derpart", "airline", "lufthansa", "booking.com"] },
  { category: "Bargeld", any: ["bargeldauszahlungvisa"] },

  // --- mobility ---
  { category: "Mobilität", any: ["mvg", "mvv", "esso", "avia", "tankstelle", "aral", "elanservice", "muenchnerverkehr", "fraport", "parkster", "parken", "bahn"] },

  // --- food and daily needs ---
  { category: "Lebensmittel", any: ["edeka", "lidl", "rewe", "penny", "aldi", "netto", "kaufland", "metzgerei", "baeckerei", "knuspr", "picnic", "kistenpfennig", "getraenke", "gemuese", "hofladen"] },
  { category: "Drogerie, Apotheke", any: ["dmdrogerie", "rossmann", "apotheke", "douglas", "payback", "coiffeur", "friseur", "beauty", "nyx*"] },
  { category: "Haushalt, Garten", any: ["ikea", "moemax", "pflanzen", "baumarkt", "obi", "hornbach"] },

  // --- eating out ---
  { category: "Restaurants, Snacks", any: ["restaurant", "ristorante", "pizzeria", "gastronomie", "gastr", "aramark", "sumup", "mcdonalds", "doener", "kebab", "autogrill", "steakhaus", "kiosk", "cafe", "bistro", "biergarten", "hirschgarten", "cocktail", "lokanta", "rasthof", "bk"] },

  // --- leisure ---
  { category: "Freizeit", any: ["cineplex", "kino", "eishalle", "playtomic", "schwimmbad", "therme"] },

  // --- online shopping, fashion ---
  { category: "Online-Shopping, Mode", any: ["amazon", "zalando", "zara", "h&m", "klarna", "tkmaxx", "ebay", "vinted", "paypal", "shein", "temu", "asos", "ernsting"] },
];
