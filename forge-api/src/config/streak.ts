/**
 * Streak, grace-day, and milestone badge policy constants.
 * Single source of truth for the backend (and returned to the app via the API).
 */

export const GRACE_DAYS_PER_MONTH = 3;

export const MILESTONES = [
  3, 7, 14, 21, 30, 45, 60, 75, 90, 120, 180, 270, 365,
] as const;

export type Milestone = (typeof MILESTONES)[number];

export type BadgeTier = "bronze" | "silver" | "sapphire" | "violet" | "legend";

export const MILESTONE_TIERS: Record<Milestone, BadgeTier> = {
  3:   "bronze",
  7:   "bronze",
  14:  "silver",
  21:  "silver",
  30:  "silver",
  45:  "sapphire",
  60:  "sapphire",
  75:  "sapphire",
  90:  "sapphire",
  120: "violet",
  180: "violet",
  270: "legend",
  365: "legend",
};

export function getBadgeTier(milestone: number): BadgeTier {
  const mapped = (MILESTONE_TIERS as Record<number, BadgeTier>)[milestone];
  if (mapped) return mapped;
  if (milestone >= 270) return "legend";
  if (milestone >= 120) return "violet";
  if (milestone >= 45) return "sapphire";
  if (milestone >= 14) return "silver";
  return "bronze";
}
