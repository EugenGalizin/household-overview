// Local tools only: loads personal config (holder names, rules, splits) from local/personal.json (gitignored).
import { readFileSync, existsSync } from "node:fs";
import { SEED_RULES } from "../src/rules/seed.js";

const path = new URL("../local/personal.json", import.meta.url);
const personal = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};

export const holderNames = personal.holderNames ?? [];
export const splits = personal.splits ?? [];
// User rules first, then the generic seed rules.
export const rules = [...(personal.rules ?? []), ...SEED_RULES];
export const options = { rules, holderNames, splits };
