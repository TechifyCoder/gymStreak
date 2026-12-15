/**
 * Study mode service.
 *
 * - Reuses computeStreak() and awardBadges() (no duplicated streak/badge/grace logic).
 * - Ensures each user has a habits row with slug 'study' (offWeekdays = []), created lazily.
 * - A Study day counts as 'done' when SUM(verified_seconds) for that day_ist >= goalSeconds.
 */
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { withDbRetry } from "../db/retry";
import {
  habits,
  studySessions,
  type Habit,
  type StudySession,
  type StudySessionFlags,
} from "../db/schema";
import { STUDY_DAILY_GOAL_SECONDS } from "../config/study";
import { serverNow, todayInKolkata } from "../lib/date";
import { logger } from "../lib/logger";
import { computeStreak, getDayStatuses, type StreakResult } from "../lib/streak";
import { validateStudySession } from "../lib/studyValidation";
import { AppError } from "../middleware/errorHandler";
import { awardBadges } from "./badges.service";

// ─── Request schema ───────────────────────────────────────────────────────────

export const createStudySessionSchema = z.object({
  id:                z.string().uuid("id must be a valid UUID"),
  startedAt:         z.string().min(1),
  endedAt:           z.string().min(1),
  verifiedSeconds:   z.number(),
  frameCount:        z.number(),
  intervalSeconds:   z.number(),
  clockDriftSeconds: z.number(),
});

export type CreateStudySessionBody = z.infer<typeof createStudySessionSchema>;

// ─── Response types ───────────────────────────────────────────────────────────

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export interface WeekStatusItem {
  date:         string;
  weekdayLabel: string;
  status:       "done" | "missed" | "grace" | "rest" | "today" | "upcoming";
}

export interface StudySummary {
  todayVerifiedSeconds:    number;
  goalSeconds:             number;
  goalMet:                 boolean;
  currentStreak:           number;
  bestStreak:              number;
  graceUsedThisMonth:      number;
  graceRemainingThisMonth: number;
  graceAllowance:          number;
  todayMissOutcome:        "forgiven" | "reset" | null;
  weekStatus:              WeekStatusItem[];
  nextMilestone:           number | null;
  daysToNext:              number | null;
}

export interface StudySessionDTO {
  id:              string;
  day_ist:         string;
  started_at:      string;
  ended_at:        string;
  verified_seconds: number;
  frame_count:     number;
  interval_seconds: number;
  flags:           StudySessionFlags;
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

export function computeStudyDoneDates(
  rows: Array<{ dayIst: string; verifiedSeconds: number }>,
  goalSeconds: number = STUDY_DAILY_GOAL_SECONDS,
): string[] {
  const totals = new Map<string, number>();
  for (const r of rows) {
    totals.set(r.dayIst, (totals.get(r.dayIst) ?? 0) + r.verifiedSeconds);
  }
  const done: string[] = [];
  for (const [day, sum] of totals.entries()) {
    if (sum >= goalSeconds) done.push(day);
  }
  return done.sort();
}

function parseUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildWeekStatus(
  today: string,
  doneDates: string[],
  offWeekdays: number[],
): WeekStatusItem[] {
  const todayDate = parseUTC(today);
  const todayWd = todayDate.getUTCDay();
  const daysSinceMonday = todayWd === 0 ? 6 : todayWd - 1;
  const monday = new Date(todayDate);
  monday.setUTCDate(monday.getUTCDate() - daysSinceMonday);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const startStr = fmtUTC(monday);
  const endStr = fmtUTC(sunday);
  const offSet = new Set(offWeekdays);

  // Single source of truth: calendar day statuses from getDayStatuses()
  const dayStatuses = getDayStatuses(
    doneDates,
    offWeekdays,
    startStr,
    endStr,
    undefined,
    today,
  );
  const statusMap = new Map(dayStatuses.map((e) => [e.date, e.status]));

  const items: WeekStatusItem[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    const dateStr = fmtUTC(d);
    const wd = d.getUTCDay();
    const label = WEEKDAY_LABELS[wd]!;
    const rawStatus = statusMap.get(dateStr) ?? "none";

    let status: WeekStatusItem["status"];
    if (dateStr === today) {
      if (rawStatus === "done") status = "done";
      else if (offSet.has(wd))  status = "rest";
      else                      status = "today";
    } else if (dateStr > today) {
      status = offSet.has(wd) ? "rest" : "upcoming";
    } else if (rawStatus === "done" || rawStatus === "grace" || rawStatus === "rest") {
      status = rawStatus;
    } else {
      status = "missed";
    }

    items.push({ date: dateStr, weekdayLabel: label, status });
  }
  return items;
}

function toSessionDTO(row: StudySession): StudySessionDTO {
  return {
    id:               row.id,
    day_ist:          row.dayIst,
    started_at:       row.startedAt instanceof Date ? row.startedAt.toISOString() : String(row.startedAt),
    ended_at:         row.endedAt instanceof Date ? row.endedAt.toISOString() : String(row.endedAt),
    verified_seconds: row.verifiedSeconds,
    frame_count:      row.frameCount,
    interval_seconds: row.intervalSeconds,
    flags:            row.flags ?? {},
  };
}

// ─── Habit provisioning ───────────────────────────────────────────────────────

export async function ensureStudyHabit(userId: string): Promise<Habit> {
  const existing = await withDbRetry(() =>
    db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.slug, "study"))),
  );
  if (existing[0]) return existing[0];

  const inserted = await db
    .insert(habits)
    .values({
      userId,
      slug:        "study",
      name:        "Study",
      offWeekdays: [],
      radiusM:     150,
    })
    .onConflictDoNothing({
      target: [habits.userId, habits.slug],
    })
    .returning();

  if (inserted[0]) return inserted[0];

  const refetched = await withDbRetry(() =>
    db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.slug, "study"))),
  );
  if (!refetched[0]) {
    throw new AppError(500, "DB_ERROR", "Failed to create study habit");
  }
  return refetched[0];
}

// ─── Summary builder ──────────────────────────────────────────────────────────

async function computeSummaryAndStreak(
  userId: string,
  studyHabit: Habit,
  today: string,
): Promise<{ summary: StudySummary; streak: StreakResult }> {
  const rows = await withDbRetry(() =>
    db
      .select({
        dayIst:          studySessions.dayIst,
        verifiedSeconds: studySessions.verifiedSeconds,
      })
      .from(studySessions)
      .where(eq(studySessions.userId, userId)),
  );

  let todayVerifiedSeconds = 0;
  for (const r of rows) {
    if (r.dayIst === today) {
      todayVerifiedSeconds += r.verifiedSeconds;
    }
  }

  const offWeekdays = (studyHabit.offWeekdays as number[]) ?? [];
  const doneDates = computeStudyDoneDates(rows, STUDY_DAILY_GOAL_SECONDS);
  const streak = computeStreak(doneDates, today, offWeekdays);
  const weekStatus = buildWeekStatus(today, doneDates, offWeekdays);

  const summary: StudySummary = {
    todayVerifiedSeconds,
    goalSeconds:             STUDY_DAILY_GOAL_SECONDS,
    goalMet:                 todayVerifiedSeconds >= STUDY_DAILY_GOAL_SECONDS,
    currentStreak:           streak.currentStreak,
    bestStreak:              streak.bestStreak,
    graceUsedThisMonth:      streak.graceUsedThisMonth,
    graceRemainingThisMonth: streak.graceRemainingThisMonth,
    graceAllowance:          streak.graceAllowance,
    todayMissOutcome:        streak.todayMissOutcome,
    weekStatus,
    nextMilestone:           streak.nextMilestone?.target ?? null,
    daysToNext:              streak.nextMilestone?.daysToGo ?? null,
  };

  return { summary, streak };
}

export async function getStudySummary(userId: string): Promise<StudySummary> {
  const studyHabit = await ensureStudyHabit(userId);
  const { summary } = await computeSummaryAndStreak(userId, studyHabit, todayInKolkata());
  return summary;
}

// ─── Create session (idempotent by client UUID) ───────────────────────────────

export async function createStudySession(
  userId: string,
  body: CreateStudySessionBody,
): Promise<{
  statusCode: number;
  body:
    | { session: StudySessionDTO; summary: StudySummary; newBadges: number[] }
    | { error: { code: string; message: string } };
}> {
  const studyHabit = await ensureStudyHabit(userId);
  const today = todayInKolkata();

  // Idempotency check: if session id already exists for this user, return stored row with 200
  const existingRows = await withDbRetry(() =>
    db
      .select()
      .from(studySessions)
      .where(eq(studySessions.id, body.id)),
  );
  const existing = existingRows[0];
  if (existing) {
    if (existing.userId !== userId) {
      throw new AppError(409, "SESSION_ID_CONFLICT", "Session id is already in use.");
    }
    const { summary } = await computeSummaryAndStreak(userId, studyHabit, today);
    return {
      statusCode: 200,
      body: { session: toSessionDTO(existing), summary, newBadges: [] },
    };
  }

  const nowMs = serverNow().getTime();
  const validated = validateStudySession(
    {
      startedAt:         body.startedAt,
      endedAt:           body.endedAt,
      verifiedSeconds:   body.verifiedSeconds,
      frameCount:        body.frameCount,
      intervalSeconds:   body.intervalSeconds,
      clockDriftSeconds: body.clockDriftSeconds,
    },
    nowMs,
  );

  if (!validated.ok) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:    validated.code,
          message: validated.message,
        },
      },
    };
  }

  const v = validated.value;
  let stored: StudySession;
  try {
    const inserted = await db
      .insert(studySessions)
      .values({
        id:              body.id,
        userId,
        startedAt:       v.startedAt,
        endedAt:         v.endedAt,
        dayIst:          v.dayIst,
        verifiedSeconds: v.verifiedSeconds,
        frameCount:      v.frameCount,
        intervalSeconds: v.intervalSeconds,
        flags:           v.flags,
      })
      .returning();

    if (!inserted[0]) {
      throw new AppError(500, "DB_ERROR", "Failed to save study session");
    }
    stored = inserted[0];
  } catch (dbErr) {
    const pgErr = dbErr as Error & { code?: string };
    if (pgErr.code === "23505") {
      const winnerRows = await withDbRetry(() =>
        db
          .select()
          .from(studySessions)
          .where(eq(studySessions.id, body.id)),
      );
      const winner = winnerRows[0];
      if (winner && winner.userId === userId) {
        const { summary } = await computeSummaryAndStreak(userId, studyHabit, today);
        return {
          statusCode: 200,
          body: { session: toSessionDTO(winner), summary, newBadges: [] },
        };
      }
      throw new AppError(409, "SESSION_ID_CONFLICT", "Session id is already in use.");
    }
    logger.error({ err: String(dbErr) }, "Unexpected DB error inserting study session");
    throw dbErr;
  }

  const { summary, streak } = await computeSummaryAndStreak(userId, studyHabit, today);

  let newBadges: number[] = [];
  try {
    newBadges = await awardBadges(userId, studyHabit.id, streak, "study");
  } catch (badgeErr) {
    logger.error(
      {
        type:    "STUDY_BADGE_AWARD_ERROR",
        userId,
        habitId: studyHabit.id,
        err:     badgeErr instanceof Error ? badgeErr.message : String(badgeErr),
        stack:   badgeErr instanceof Error ? badgeErr.stack : undefined,
      },
      "Failed to award study badges after session (continuing)",
    );
  }

  return {
    statusCode: 201,
    body: {
      session: toSessionDTO(stored),
      summary,
      newBadges,
    },
  };
}

// ─── List recent sessions ─────────────────────────────────────────────────────

export async function listStudySessions(
  userId: string,
  limitRaw: number,
): Promise<{ sessions: StudySessionDTO[] }> {
  const limit = Math.max(1, Math.min(100, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 30));
  const rows = await withDbRetry(() =>
    db
      .select()
      .from(studySessions)
      .where(eq(studySessions.userId, userId))
      .orderBy(desc(studySessions.startedAt))
      .limit(limit),
  );

  return {
    sessions: rows.map(toSessionDTO),
  };
}
