/**
 * Preview script for Forge widget pure state picker.
 *
 * Run with:
 *   ..\forge-api\node_modules\.bin\tsx.cmd scripts/preview-widget-state.ts
 */
import { parseWidgetSnapshot, selectWidgetState } from "../src/widget/selectWidgetState";
import type { WidgetSnapshot } from "../src/widget/types";

const TODAY = "2026-12-15";

const base: WidgetSnapshot = {
  dateIST: TODAY,
  streak: 5,
  bestStreak: 12,
  todayStatus: "none",
  nextMilestone: 7,
  daysToNext: 2,
  updatedAtMs: Date.parse("2026-12-15T10:00:00.000Z"),
};

const cases: Array<{ name: string; raw: string | null }> = [
  { name: "empty (null)", raw: null },
  { name: "corrupted JSON", raw: "{not-json" },
  { name: "stale (yesterday completed)", raw: JSON.stringify({ ...base, dateIST: "2026-12-14", todayStatus: "completed" }) },
  { name: "fresh pending (none)", raw: JSON.stringify({ ...base, todayStatus: "none" }) },
  { name: "fresh started", raw: JSON.stringify({ ...base, todayStatus: "started", daysToNext: 1 }) },
  { name: "fresh completed", raw: JSON.stringify({ ...base, todayStatus: "completed", daysToNext: 11 }) },
  { name: "fresh rest day", raw: JSON.stringify({ ...base, todayStatus: "rest", daysToNext: null, nextMilestone: null }) },
];

console.log(`=== selectWidgetState (todayIST=${TODAY}) ===`);
for (const c of cases) {
  const parsed = parseWidgetSnapshot(c.raw);
  const state = selectWidgetState(parsed, TODAY);
  console.log(`  - ${c.name}: ${JSON.stringify(state)}`);
}
