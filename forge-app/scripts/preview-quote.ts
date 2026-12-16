/**
 * Preview / sanity check script for pickDailyQuote (Forge C1).
 *
 * Run with:
 *   ..\forge-api\node_modules\.bin\tsx.cmd scripts/preview-quote.ts
 */
import realQuotes from "../src/data/quotes.json";
import { pickDailyQuote } from "../src/copy/quotes";

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

console.log("=== Daily Quote Checks (C1) ===");

// 1. Empty file
assert(pickDailyQuote([], "gym", "2026-12-16") === null, "empty list must return null");
console.log("  empty list -> null (ok)");

// 2. Only gym quotes while Study is selected -> falls back to 'all'; if none, null
const onlyGym = [{ text: "Gym only", habit: "gym" }];
assert(pickDailyQuote(onlyGym, "study", "2026-12-16") === null, "only gym for study must return null");
const gymAndAll = [
  { text: "Gym only", habit: "gym" },
  { text: "Shared quote", habit: "all" },
];
assert(
  pickDailyQuote(gymAndAll, "study", "2026-12-16")?.text === "Shared quote",
  "study falls back to 'all'",
);
console.log("  only gym for study -> null; with 'all' -> falls back to 'all' (ok)");

// 3. Same date gives same quote
const a = pickDailyQuote(realQuotes, "gym", "2026-12-16");
const b = pickDailyQuote(realQuotes, "gym", "2026-12-16");
assert(a !== null && b !== null && a.text === b.text, "same date must return same quote");
console.log("  same date (gym, 2026-12-16):", a?.text);

// 4. Next date gives next quote
const next = pickDailyQuote(realQuotes, "gym", "2026-12-17");
assert(next !== null && next.text !== a!.text, "next date must advance quote");
console.log("  next date (gym, 2026-12-17):", next?.text);
console.log("  study date (2026-12-16):", pickDailyQuote(realQuotes, "study", "2026-12-16")?.text);

// 5. Malformed entries skipped without crashing
const messy = [
  null,
  "string entry",
  { author: "No text" },
  { text: 123, habit: "all" },
  { text: "   ", habit: "all" },
  { text: "Valid survivor", habit: "all", author: "Author" },
];
const survivor = pickDailyQuote(messy, "study", "2026-12-16");
assert(survivor?.text === "Valid survivor", "malformed entries must be skipped");
assert(pickDailyQuote("not-an-array", "gym", "2026-12-16") === null, "non-array must return null");
console.log("  malformed entries skipped ->", survivor?.text, "(ok)");

console.log("All quote checks passed.");
