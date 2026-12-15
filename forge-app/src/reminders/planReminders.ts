/**
 * planReminders — PURE function. No React, Expo, or network imports.
 *
 * Plans up to 3 local notifications (today, today+1, today+2 on the Asia/Kolkata
 * calendar), skipping offWeekdays and past times.
 */
import {
  buildReminderContent,
  type ReminderContent,
  type ReminderMissOutcome,
} from "./buildReminderContent";
import { buildWeeklySummaryContent } from "./buildWeeklySummaryContent";

const IST_TIMEZONE = "Asia/Kolkata";
const ONE_MINUTE_MS = 60_000;
const GRACE_RESET_ALLOWANCE = 3;

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export interface PlanRemindersInput {
  now:               Date;
  time:              { hour: number; minute: number };
  checkedInToday:    boolean;
  streak?:           number | null;
  bestStreak?:       number | null;
  graceRemaining?:   number | null;
  todayMissOutcome?: ReminderMissOutcome;
  nextMilestone?:    number | null;
  daysToNext?:       number | null;
  offWeekdays?:      number[]; // 0 = Sunday
  todayDateIST:      string;   // "YYYY-MM-DD"
}

export interface PlannedReminder {
  id:      string; // "forge-reminder-YYYY-MM-DD"
  fireAt:  Date;
  content: ReminderContent;
}

function parseDateParts(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split("-").map(Number);
  return {
    year:  y ?? 1970,
    month: m ?? 1,
    day:   d ?? 1,
  };
}

function addCalendarDays(dateStr: string, offsetDays: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + offsetDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function weekdayInIST(dateStr: string): number {
  const { year, month, day } = parseDateParts(dateStr);
  // 06:30 UTC === 12:00 IST — safely midday in Asia/Kolkata
  const middayIST = new Date(Date.UTC(year, month - 1, day, 6, 30, 0));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TIMEZONE,
    weekday:  "short",
  }).formatToParts(middayIST);
  const label = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  return WEEKDAY_MAP[label] ?? 0;
}

function localFireAt(dateStr: string, hour: number, minute: number): Date {
  const { year, month, day } = parseDateParts(dateStr);
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

function computeTomorrowMissOutcome(
  streak: number | null | undefined,
  graceRemaining: number | null | undefined,
): ReminderMissOutcome {
  if (typeof streak !== "number" || !Number.isFinite(streak) || streak <= 0) {
    return null;
  }
  if (typeof graceRemaining !== "number" || !Number.isFinite(graceRemaining)) {
    return null;
  }
  return graceRemaining > 0 ? "forgiven" : "reset";
}

export function planReminders(input: PlanRemindersInput): PlannedReminder[] {
  const offSet = new Set<number>(input.offWeekdays ?? [0]);
  const todayMonth = input.todayDateIST.slice(0, 7);
  const planned: PlannedReminder[] = [];

  for (const offset of [0, 1, 2] as const) {
    const dateStr = addCalendarDays(input.todayDateIST, offset);
    const weekday = weekdayInIST(dateStr);
    if (offSet.has(weekday)) continue;

    const fireAt = localFireAt(dateStr, input.time.hour, input.time.minute);

    if (offset === 0) {
      // Today: only if more than 1 minute in the future and not checked in yet
      if (input.checkedInToday) continue;
      if (fireAt.getTime() <= input.now.getTime() + ONE_MINUTE_MS) continue;

      const content = buildReminderContent({
        streak:           input.streak,
        bestStreak:       input.bestStreak,
        todayMissOutcome: input.todayMissOutcome,
        graceRemaining:   input.graceRemaining,
        nextMilestone:    input.nextMilestone,
        daysToNext:       input.daysToNext,
        certain:          true,
      });

      planned.push({
        id: `forge-reminder-${dateStr}`,
        fireAt,
        content,
      });
      continue;
    }

    if (offset === 1) {
      if (input.checkedInToday) {
        const isNewMonth = dateStr.slice(0, 7) !== todayMonth;
        const tomorrowGrace = isNewMonth ? GRACE_RESET_ALLOWANCE : input.graceRemaining;
        const tomorrowOutcome = computeTomorrowMissOutcome(input.streak, tomorrowGrace);

        const content = buildReminderContent({
          streak:           input.streak,
          bestStreak:       input.bestStreak,
          todayMissOutcome: tomorrowOutcome,
          graceRemaining:   tomorrowGrace,
          nextMilestone:    input.nextMilestone,
          daysToNext:       input.daysToNext,
          certain:          true,
        });

        planned.push({
          id: `forge-reminder-${dateStr}`,
          fireAt,
          content,
        });
      } else {
        const content = buildReminderContent({
          bestStreak: input.bestStreak,
          certain:    false,
        });

        planned.push({
          id: `forge-reminder-${dateStr}`,
          fireAt,
          content,
        });
      }
      continue;
    }

    // offset === 2: always uncertain safe text
    const content = buildReminderContent({
      bestStreak: input.bestStreak,
      certain:    false,
    });
    planned.push({
      id: `forge-reminder-${dateStr}`,
      fireAt,
      content,
    });
  }

  return planned;
}

// ─── Weekly summary planner ───────────────────────────────────────────────────

export const WEEKLY_SUMMARY_HOUR = 9;
export const WEEKLY_SUMMARY_MINUTE = 0;

export interface PlanWeeklySummaryInput {
  now:          Date;
  todayDateIST: string; // "YYYY-MM-DD"
  offWeekdays?: number[]; // 0 = Sunday
  done:         number;
  scheduled:    number;
  streak:       number;
  bestStreak:   number;
}

export function planWeeklySummary(input: PlanWeeklySummaryInput): PlannedReminder {
  const offSet = new Set<number>(input.offWeekdays ?? [0]);
  // Default rest day is Sunday (0). If Sunday is not in offWeekdays,
  // still use Sunday (0), the last day of Forge's Monday–Sunday week.
  const targetWeekday = offSet.has(0) ? 0 : 0;

  const todayWeekday = weekdayInIST(input.todayDateIST);
  let daysAhead = (targetWeekday - todayWeekday + 7) % 7;
  let targetDateStr = addCalendarDays(input.todayDateIST, daysAhead);
  let fireAt = localFireAt(targetDateStr, WEEKLY_SUMMARY_HOUR, WEEKLY_SUMMARY_MINUTE);

  if (fireAt.getTime() <= input.now.getTime() + ONE_MINUTE_MS) {
    daysAhead += 7;
    targetDateStr = addCalendarDays(input.todayDateIST, daysAhead);
    fireAt = localFireAt(targetDateStr, WEEKLY_SUMMARY_HOUR, WEEKLY_SUMMARY_MINUTE);
  }

  return {
    id: `forge-weekly-${targetDateStr}`,
    fireAt,
    content: buildWeeklySummaryContent({
      done:       input.done,
      scheduled:  input.scheduled,
      streak:     input.streak,
      bestStreak: input.bestStreak,
    }),
  };
}
