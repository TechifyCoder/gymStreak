/**
 * buildReminderContent — PURE function. No React, Expo, or network imports.
 *
 * Produces deterministic, concise notification copy from real streak/badge state.
 * Never crashes when optional fields are missing; caps body at 120 characters.
 */

export type ReminderMissOutcome = "reset" | "forgiven" | null | undefined;

export interface ReminderContentInput {
  streak?:           number | null;
  bestStreak?:       number | null;
  todayMissOutcome?: ReminderMissOutcome;
  graceRemaining?:   number | null;
  nextMilestone?:    number | null;
  daysToNext?:       number | null;
  certain:           boolean;
}

export interface ReminderContent {
  title: string;
  body:  string;
}

const MAX_BODY_LENGTH = 120;

function toNonNegInt(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

function dayWord(count: number): string {
  return count === 1 ? "day" : "days";
}

function joinSentences(parts: Array<string | null | undefined>): string {
  return parts.filter((p): p is string => Boolean(p && p.length > 0)).join(" ");
}

function clampBody(body: string): string {
  if (body.length <= MAX_BODY_LENGTH) return body;
  return `${body.slice(0, MAX_BODY_LENGTH - 3).trimEnd()}...`;
}

export function buildReminderContent(input: ReminderContentInput): ReminderContent {
  const streak = toNonNegInt(input.streak);
  const best = toNonNegInt(input.bestStreak);
  const graceRemaining = toNonNegInt(input.graceRemaining);
  const nextMilestoneRaw = toNonNegInt(input.nextMilestone);
  const nextMilestone = nextMilestoneRaw !== null && nextMilestoneRaw > 0 ? nextMilestoneRaw : null;
  const daysToNext = toNonNegInt(input.daysToNext);
  const outcome =
    input.todayMissOutcome === "reset" || input.todayMissOutcome === "forgiven"
      ? input.todayMissOutcome
      : null;

  // Safe / uncertain copy (tomorrow without check-in, or day +2)
  if (!input.certain) {
    const bestSentence =
      best !== null && best > 0 ? `Best streak: ${best} ${dayWord(best)}.` : null;
    const body = clampBody(joinSentences([bestSentence, "Open Forge to check in."]));
    return { title: "Gym time", body };
  }

  // Optional badge countdown appended when 2 <= daysToNext <= 10
  const countdownSentence =
    daysToNext !== null && daysToNext >= 2 && daysToNext <= 10 && nextMilestone !== null
      ? `${daysToNext} days to your ${nextMilestone}-day badge.`
      : null;

  let title = "Gym time";
  let firstSentence = "Open Forge to check in.";
  let bestSentence: string | null = null;

  if (daysToNext === 1 && nextMilestone !== null) {
    // Badge day overrides title and first sentence of streak cases
    title = "Badge day";
    firstSentence =
      streak !== null
        ? `Check in today to earn your ${nextMilestone}-day badge. Streak: ${streak} ${dayWord(streak)}.`
        : `Check in today to earn your ${nextMilestone}-day badge.`;
  } else if (streak !== null && streak > 0 && outcome === "reset") {
    title = `${streak}-day streak at risk`;
    firstSentence = "Skip today and your streak resets.";
    bestSentence = best !== null && best > 0 ? `Best: ${best} ${dayWord(best)}.` : null;
  } else if (streak !== null && streak > 0 && outcome === "forgiven") {
    title = `${streak}-day streak`;
    firstSentence =
      graceRemaining !== null
        ? `Skip today and a free pass is used (${graceRemaining} left).`
        : "Skip today and a free pass is used.";
    bestSentence = best !== null && best > 0 ? `Best: ${best} ${dayWord(best)}.` : null;
  } else if (streak === 0 && best !== null && best > 0) {
    title = "Fresh start today";
    firstSentence = `Your best streak is ${best} ${dayWord(best)}. One check-in starts the next one.`;
  } else if (streak === 0 && (best === 0 || best === null)) {
    title = "Day 1 starts today";
    firstSentence = "One check-in starts your streak.";
  } else if (streak !== null && streak > 0) {
    title = `${streak}-day streak`;
    firstSentence = "Check in today to keep it going.";
    bestSentence = best !== null && best > 0 ? `Best: ${best} ${dayWord(best)}.` : null;
  } else {
    bestSentence = best !== null && best > 0 ? `Best streak: ${best} ${dayWord(best)}.` : null;
  }

  // Enforce 120-character cap: drop countdown sentence first, then best sentence
  let body = joinSentences([firstSentence, bestSentence, countdownSentence]);
  if (body.length > MAX_BODY_LENGTH && countdownSentence) {
    body = joinSentences([firstSentence, bestSentence]);
  }
  if (body.length > MAX_BODY_LENGTH && bestSentence) {
    body = joinSentences([firstSentence]);
  }

  return { title, body: clampBody(body) };
}
