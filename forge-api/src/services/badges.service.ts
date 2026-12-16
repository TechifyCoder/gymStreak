import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { withDbRetry } from "../db/retry";
import { badges, checkins, habits, studyGoalChanges, studySessions } from "../db/schema";
import { MILESTONES, getBadgeTier, type BadgeTier } from "../config/streak";
import { computeStudyDoneDatesByGoal } from "../lib/studyGoal";
import { todayInKolkata } from "../lib/date";
import { logger } from "../lib/logger";
import { computeStreak, type StreakResult } from "../lib/streak";

export interface BadgeItem {
  milestone:  number;
  tier:       BadgeTier;
  earned:     boolean;
  earnedDate: string | null;
}

export interface BadgesPayload {
  currentStreak: number;
  bestStreak:    number;
  nextMilestone: number | null;
  daysToNext:    number | null;
  badges:        BadgeItem[];
}

async function loadStreakForHabit(
  userId: string,
  habitId: string,
  offWeekdays?: number[],
  habitSlug: "gym" | "study" = "gym",
): Promise<StreakResult> {
  let effectiveOffWeekdays = offWeekdays;
  if (!effectiveOffWeekdays) {
    const habitRows = await withDbRetry(() =>
      db
        .select({ offWeekdays: habits.offWeekdays })
        .from(habits)
        .where(and(eq(habits.id, habitId), eq(habits.userId, userId))),
    );
    effectiveOffWeekdays =
      (habitRows[0]?.offWeekdays as number[] | undefined) ?? (habitSlug === "study" ? [] : [0]);
  }

  let doneDates: string[];
  if (habitSlug === "study") {
    const [sessionRows, goalRows] = await Promise.all([
      withDbRetry(() =>
        db
          .select({
            dayIst:          studySessions.dayIst,
            verifiedSeconds: studySessions.verifiedSeconds,
          })
          .from(studySessions)
          .where(eq(studySessions.userId, userId)),
      ),
      withDbRetry(() =>
        db
          .select({
            effectiveFrom: studyGoalChanges.effectiveFrom,
            minutes:       studyGoalChanges.minutes,
          })
          .from(studyGoalChanges)
          .where(eq(studyGoalChanges.userId, userId)),
      ),
    ]);
    doneDates = computeStudyDoneDatesByGoal(sessionRows, goalRows);
  } else {
    const checkinRows = await withDbRetry(() =>
      db
        .select({ checkinDate: checkins.checkinDate })
        .from(checkins)
        .where(
          and(
            eq(checkins.userId, userId),
            eq(checkins.habitId, habitId),
            eq(checkins.valid, true),
            eq(checkins.status, "completed"),
          ),
        ),
    );
    doneDates = checkinRows.map((r) => r.checkinDate);
  }

  const today = todayInKolkata();
  return computeStreak(doneDates, today, effectiveOffWeekdays);
}

/**
 * Computes the user's streak from checkins and inserts every milestone up to
 * bestStreak that is not already stored in `badges`, using the earliest
 * earned_date from computeStreak().milestoneDates.
 *
 * Idempotent (INSERT ... ON CONFLICT DO NOTHING). Never deletes badges.
 * Returns only the milestone numbers newly inserted by this call.
 */
export async function awardBadges(
  userId: string,
  habitId: string,
  precomputedStreak?: StreakResult,
  habitSlug: "gym" | "study" = "gym",
): Promise<number[]> {
  const streak = precomputedStreak ?? (await loadStreakForHabit(userId, habitId, undefined, habitSlug));

  const eligible = MILESTONES.filter(
    (m) => m <= streak.bestStreak && streak.milestoneDates[m] !== undefined,
  );

  if (eligible.length === 0) return [];

  const inserted = await db
    .insert(badges)
    .values(
      eligible.map((m) => ({
        userId,
        habitId,
        milestone:  m,
        earnedDate: streak.milestoneDates[m]!,
      })),
    )
    .onConflictDoNothing({
      target: [badges.userId, badges.habitId, badges.milestone],
    })
    .returning({ milestone: badges.milestone });

  return inserted.map((r) => r.milestone).sort((a, b) => a - b);
}

/**
 * Builds the GET /api/v1/habits/gym/badges payload.
 * Silently calls awardBadges first to backfill history earned before v1.2.
 */
export async function getBadgesPayload(
  userId: string,
  habitId: string,
  offWeekdays: number[],
): Promise<BadgesPayload> {
  const streak = await loadStreakForHabit(userId, habitId, offWeekdays);

  try {
    await awardBadges(userId, habitId, streak);
  } catch (err) {
    logger.error(
      {
        type:    "BADGE_BACKFILL_ERROR",
        userId,
        habitId,
        err:     err instanceof Error ? err.message : String(err),
        stack:   err instanceof Error ? err.stack : undefined,
      },
      "Failed to backfill badges on read (continuing)",
    );
  }

  const earnedRows = await withDbRetry(() =>
    db
      .select({
        milestone:  badges.milestone,
        earnedDate: badges.earnedDate,
      })
      .from(badges)
      .where(and(eq(badges.userId, userId), eq(badges.habitId, habitId))),
  );

  const earnedMap = new Map<number, string>();
  for (const row of earnedRows) {
    earnedMap.set(row.milestone, row.earnedDate);
  }

  const badgeList: BadgeItem[] = MILESTONES.map((m) => ({
    milestone:  m,
    tier:       getBadgeTier(m),
    earned:     earnedMap.has(m),
    earnedDate: earnedMap.get(m) ?? null,
  }));

  return {
    currentStreak: streak.currentStreak,
    bestStreak:    streak.bestStreak,
    nextMilestone: streak.nextMilestone?.target ?? null,
    daysToNext:    streak.nextMilestone?.daysToGo ?? null,
    badges:        badgeList,
  };
}
