/**
 * buildWeeklySummaryContent — PURE function. No React, Expo, or network imports.
 *
 * Produces deterministic weekly summary notification copy from real stats data.
 */
import type { ReminderContent } from "./buildReminderContent";

export interface WeeklySummaryContentInput {
  done:       number;
  scheduled:  number;
  streak:     number;
  bestStreak: number;
}

function clampNonNegInt(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

function dayWord(count: number): string {
  return count === 1 ? "day" : "days";
}

export function buildWeeklySummaryContent(
  input: WeeklySummaryContentInput,
): ReminderContent {
  const done = clampNonNegInt(input.done);
  const scheduled = clampNonNegInt(input.scheduled);
  const streak = clampNonNegInt(input.streak);
  const bestStreak = clampNonNegInt(input.bestStreak);

  if (done === 0) {
    return {
      title: "New week, fresh start",
      body:  `Your best streak is ${bestStreak} ${dayWord(bestStreak)}. One check-in starts the next one.`,
    };
  }

  if (scheduled > 0 && done === scheduled) {
    return {
      title: "Perfect week",
      body:  `${scheduled} of ${scheduled} ${dayWord(scheduled)}. Streak: ${streak} ${dayWord(streak)}.`,
    };
  }

  return {
    title: `Week done: ${done} of ${scheduled} ${dayWord(scheduled)}`,
    body:  `Streak: ${streak} ${dayWord(streak)}. Best: ${bestStreak} ${dayWord(bestStreak)}.`,
  };
}
