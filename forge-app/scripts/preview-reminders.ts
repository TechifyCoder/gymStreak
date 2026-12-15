/**
 * Preview script for Forge v1.3 pure reminder functions.
 *
 * Run with:
 *   npx tsx scripts/preview-reminders.ts
 */
import { buildReminderContent } from "../src/reminders/buildReminderContent";
import { buildWeeklySummaryContent } from "../src/reminders/buildWeeklySummaryContent";
import { planReminders, planWeeklySummary } from "../src/reminders/planReminders";

function printHeader(title: string): void {
  console.log(`\n=== ${title} ===`);
}

function fmtLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function printPlan(label: string, items: ReturnType<typeof planReminders>): void {
  printHeader(label);
  if (items.length === 0) {
    console.log("  (no reminders scheduled)");
    return;
  }
  for (const item of items) {
    console.log(
      `  [${item.id}] @ ${fmtLocal(item.fireAt)} | "${item.content.title}" -> "${item.content.body}" (${item.content.body.length} chars)`,
    );
  }
}

// ─── buildReminderContent cases ──────────────────────────────────────────────

printHeader("buildReminderContent cases");

const contentCases: Array<{ name: string; input: Parameters<typeof buildReminderContent>[0] }> = [
  {
    name: "reset risk (streak 5, best 12, countdown 9)",
    input: {
      streak: 5, bestStreak: 12, todayMissOutcome: "reset",
      graceRemaining: 0, nextMilestone: 14, daysToNext: 9, certain: true,
    },
  },
  {
    name: "forgiven (streak 5, best 12, grace 2, countdown 9)",
    input: {
      streak: 5, bestStreak: 12, todayMissOutcome: "forgiven",
      graceRemaining: 2, nextMilestone: 14, daysToNext: 9, certain: true,
    },
  },
  {
    name: "streak 0 with best > 0",
    input: {
      streak: 0, bestStreak: 12, todayMissOutcome: null,
      graceRemaining: 3, nextMilestone: 3, daysToNext: 3, certain: true,
    },
  },
  {
    name: "streak 0 and best 0",
    input: {
      streak: 0, bestStreak: 0, todayMissOutcome: null,
      graceRemaining: 3, nextMilestone: 3, daysToNext: 3, certain: true,
    },
  },
  {
    name: "badge day (daysToNext = 1, streak 6, next 7)",
    input: {
      streak: 6, bestStreak: 12, todayMissOutcome: "forgiven",
      graceRemaining: 2, nextMilestone: 7, daysToNext: 1, certain: true,
    },
  },
  {
    name: "countdown at 10 days (included)",
    input: {
      streak: 4, bestStreak: 4, todayMissOutcome: "forgiven",
      graceRemaining: 3, nextMilestone: 14, daysToNext: 10, certain: true,
    },
  },
  {
    name: "countdown at 11 days (omitted)",
    input: {
      streak: 3, bestStreak: 3, todayMissOutcome: "forgiven",
      graceRemaining: 3, nextMilestone: 14, daysToNext: 11, certain: true,
    },
  },
  {
    name: "missing fields (all optional undefined)",
    input: { certain: true },
  },
  {
    name: "missing fields (uncertain, best missing)",
    input: { certain: false },
  },
  {
    name: "singular 1 day (reset)",
    input: {
      streak: 1, bestStreak: 1, todayMissOutcome: "reset",
      graceRemaining: 0, nextMilestone: 3, daysToNext: 2, certain: true,
    },
  },
  {
    name: "singular 1 day (streak 0, best 1)",
    input: {
      streak: 0, bestStreak: 1, todayMissOutcome: null,
      graceRemaining: 3, nextMilestone: 3, daysToNext: 3, certain: true,
    },
  },
  {
    name: "singular 1 day (badge day, streak 1)",
    input: {
      streak: 1, bestStreak: 1, todayMissOutcome: "forgiven",
      graceRemaining: 1, nextMilestone: 3, daysToNext: 1, certain: true,
    },
  },
  {
    name: "singular 1 day (uncertain, best 1)",
    input: { bestStreak: 1, certain: false },
  },
];

for (const c of contentCases) {
  const out = buildReminderContent(c.input);
  console.log(`  - ${c.name}: "${out.title}" -> "${out.body}" (${out.body.length} chars)`);
}

// ─── planReminders cases ─────────────────────────────────────────────────────

// 1. Checked in today (no notification today; tomorrow certain)
printPlan(
  "planReminders: checked in today (Tue 2026-12-15, 10:00 -> 18:00)",
  planReminders({
    now: new Date(2026, 11, 15, 10, 0),
    time: { hour: 18, minute: 0 },
    checkedInToday: true,
    streak: 5,
    bestStreak: 12,
    graceRemaining: 2,
    todayMissOutcome: null,
    nextMilestone: 14,
    daysToNext: 9,
    offWeekdays: [0],
    todayDateIST: "2026-12-15",
  }),
);

// 2. Reminder time already passed (18:00 vs now 18:05)
printPlan(
  "planReminders: reminder time already passed (Tue 2026-12-15, 18:05 -> 18:00)",
  planReminders({
    now: new Date(2026, 11, 15, 18, 5),
    time: { hour: 18, minute: 0 },
    checkedInToday: false,
    streak: 5,
    bestStreak: 12,
    graceRemaining: 0,
    todayMissOutcome: "reset",
    nextMilestone: 14,
    daysToNext: 9,
    offWeekdays: [0],
    todayDateIST: "2026-12-15",
  }),
);

// 3. Saturday with Sunday off (2026-12-19 Sat, 2026-12-20 Sun skipped, 2026-12-21 Mon uncertain)
printPlan(
  "planReminders: Saturday with Sunday off (2026-12-19 Sat)",
  planReminders({
    now: new Date(2026, 11, 19, 10, 0),
    time: { hour: 18, minute: 0 },
    checkedInToday: false,
    streak: 6,
    bestStreak: 12,
    graceRemaining: 1,
    todayMissOutcome: "forgiven",
    nextMilestone: 7,
    daysToNext: 1,
    offWeekdays: [0],
    todayDateIST: "2026-12-19",
  }),
);

// 4. Month boundary: Dec 31 checked in, graceRemaining 0 -> Jan 1 gets fresh grace = 3 ("forgiven")
printPlan(
  "planReminders: month boundary (Thu 2026-12-31 checked in, grace 0 -> Jan 1 grace 3)",
  planReminders({
    now: new Date(2026, 11, 31, 10, 0),
    time: { hour: 18, minute: 0 },
    checkedInToday: true,
    streak: 8,
    bestStreak: 12,
    graceRemaining: 0,
    todayMissOutcome: null,
    nextMilestone: 14,
    daysToNext: 6,
    offWeekdays: [0],
    todayDateIST: "2026-12-31",
  }),
);

// 5. Missing fields
printPlan(
  "planReminders: missing optional fields (Wed 2026-12-16, 10:00 -> 18:00)",
  planReminders({
    now: new Date(2026, 11, 16, 10, 0),
    time: { hour: 18, minute: 0 },
    checkedInToday: false,
    offWeekdays: [0],
    todayDateIST: "2026-12-16",
  }),
);

// ─── buildWeeklySummaryContent & planWeeklySummary cases ─────────────────────

printHeader("buildWeeklySummaryContent cases");

const weeklyCases: Array<{
  name: string;
  input: Parameters<typeof buildWeeklySummaryContent>[0];
}> = [
  { name: "perfect week (5 of 5)", input: { done: 5, scheduled: 5, streak: 5, bestStreak: 12 } },
  { name: "partial week (3 of 5)", input: { done: 3, scheduled: 5, streak: 3, bestStreak: 12 } },
  { name: "zero week (0 of 5)", input: { done: 0, scheduled: 5, streak: 0, bestStreak: 12 } },
  { name: "singular (1 of 1 day)", input: { done: 1, scheduled: 1, streak: 1, bestStreak: 1 } },
];

for (const c of weeklyCases) {
  const out = buildWeeklySummaryContent(c.input);
  console.log(`  - ${c.name}: "${out.title}" -> "${out.body}" (${out.body.length} chars)`);
}

printPlan("planWeeklySummary: Tuesday -> coming Sunday 09:00", [
  planWeeklySummary({
    now: new Date(2026, 11, 15, 16, 0),
    todayDateIST: "2026-12-15",
    offWeekdays: [0],
    done: 3,
    scheduled: 5,
    streak: 3,
    bestStreak: 12,
  }),
]);

printPlan("planWeeklySummary: Sunday 09:05 -> next Sunday 09:00", [
  planWeeklySummary({
    now: new Date(2026, 11, 20, 9, 5),
    todayDateIST: "2026-12-20",
    offWeekdays: [0],
    done: 5,
    scheduled: 5,
    streak: 8,
    bestStreak: 12,
  }),
]);
