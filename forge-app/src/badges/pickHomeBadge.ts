/**
 * pickHomeBadge — PURE helper selecting which badge to display on Home.
 * ZERO React, Expo, or network imports.
 */
import { BADGE_MILESTONES, getBadgeInfo, type BadgeHabit } from "./badgeCatalog";

export interface EarnedBadgeRef {
  milestone:  number;
  earnedDate: string | null;
}

export type HomeBadgeSelection =
  | {
      kind:       "earned";
      habit:      BadgeHabit;
      milestone:  number;
      name:       string;
      earnedDate: string | null;
      nextMilestone: number | null;
      daysToNext:    number | null;
    }
  | {
      kind:          "next";
      habit:         BadgeHabit;
      milestone:     number;
      name:          string;
      progress:      number; // 0..1
      daysToNext:    number;
    };

export function pickHomeBadge(
  earnedList: EarnedBadgeRef[],
  streak: number,
  habit: BadgeHabit,
): HomeBadgeSelection {
  const safeStreak = Number.isFinite(streak) && streak > 0 ? Math.floor(streak) : 0;
  const nextMilestone = BADGE_MILESTONES.find((m) => m > safeStreak) ?? null;
  const daysToNext = nextMilestone !== null ? Math.max(0, nextMilestone - safeStreak) : null;

  if (earnedList.length > 0) {
    // Latest earned: sort by earnedDate desc when present, tie-break by highest milestone
    const sorted = [...earnedList].sort((a, b) => {
      const da = a.earnedDate ?? "";
      const db = b.earnedDate ?? "";
      if (da !== db) return db.localeCompare(da);
      return b.milestone - a.milestone;
    });
    const latest = sorted[0]!;
    const info = getBadgeInfo(habit, latest.milestone);
    return {
      kind:          "earned",
      habit,
      milestone:     latest.milestone,
      name:          info.name,
      earnedDate:    latest.earnedDate,
      nextMilestone,
      daysToNext,
    };
  }

  const firstTarget = nextMilestone ?? BADGE_MILESTONES[0];
  const info = getBadgeInfo(habit, firstTarget);
  return {
    kind:       "next",
    habit,
    milestone:  firstTarget,
    name:       info.name,
    progress:   Math.max(0, Math.min(safeStreak / firstTarget, 1)),
    daysToNext: Math.max(0, firstTarget - safeStreak),
  };
}
