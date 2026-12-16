/**
 * Study mode service (with per-user daily goals, plannedSeconds, and month history).
 *
 * - Reuses computeStreak(), getDayStatuses(), and awardBadges().
 * - Ensures each user has a habits row with slug 'study' (offWeekdays = []), created lazily.
 * - A Study day counts as 'done' when SUM(verified_seconds) >= goalMinutesForDate(day) * 60.
 */
import { z } from "zod";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { withDbRetry } from "../db/retry";
import {
  habits,
  studyGoalChanges,
  studySessions,
  type Habit,
  type StudySession,
  type StudySessionFlags,
} from "../db/schema";
import { GRACE_DAYS_PER_MONTH } from "../config/streak";
import {
  STUDY_GOAL_MAX_MINUTES,
  STUDY_GOAL_MIN_MINUTES,
  STUDY_GOAL_STEP_MINUTES,
} from "../config/study";
import { addDaysToDateStr, serverNow, todayInKolkata } from "../lib/date";
import { logger } from "../lib/logger";
import { computeStreak, getDayStatuses, type StreakResult } from "../lib/streak";
import {
  computeStudyDoneDatesByGoal,
  getGoalMinutesForDate,
  type StudyGoalChange,
} from "../lib/studyGoal";
import { validateStudySession } from "../lib/studyValidation";
import { AppError } from "../middleware/errorHandler";
import { awardBadges } from "./badges.service";

// ─── Request schemas ──────────────────────────────────────────────────────────

export const createStudySessionSchema = z.object({
  id:                z.string().uuid("id must be a valid UUID"),
  startedAt:         z.string().min(1),
  endedAt:           z.string().min(1),
  verifiedSeconds:   z.number(),
  frameCount:        z.number(),
  intervalSeconds:   z.number(),
  clockDriftSeconds: z.number(),
  plannedSeconds:    z.unknown().optional(),
});

export type CreateStudySessionBody = z.infer<typeof createStudySessionSchema>;

// ─── Response types ───────────────────────────────────────────────────────────

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface PendingStudyGoal {
  minutes:       number;
  effectiveFrom: string;
}

export interface WeekStatusItem {
  date:         string;
  weekdayLabel: string;
  status:       "done" | "missed" | "grace" | "rest" | "today" | "upcoming";
}

export interface StudySummary {
  todayVerifiedSeconds:    number;
  goalSeconds:             number;
  todayGoalSeconds:        number;
  goalMinutes:             number;
  pendingGoal:             PendingStudyGoal | null;
  goalMet:                 boolean;
  sessionsToday:           number;
  remainingSeconds:        number;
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
  id:               string;
  day_ist:          string;
  started_at:       string;
  ended_at:         string;
  verified_seconds: number;
  frame_count:      number;
  interval_seconds: number;
  planned_seconds:  number | null;
  flags:            StudySessionFlags;
}

export interface StudyHistoryDay {
  date:            string;
  status:          "done" | "grace" | "missed" | "none";
  verifiedSeconds: number;
  goalSeconds:     number;
}

export interface StudyHistoryResponse {
  month:        string;
  firstMonth:   string;
  currentMonth: string;
  todayPending: boolean;
  days:         StudyHistoryDay[];
  stats: {
    done:                  number;
    grace:                 number;
    missed:                number;
    totalSeconds:          number;
    longestSessionSeconds: number;
    bestRunInMonth:        number;
  };
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

export function computeStudyDoneDates(
  rows: Array<{ dayIst: string; verifiedSeconds: number }>,
  changesOrGoalSeconds?: StudyGoalChange[] | number,
): string[] {
  if (Array.isArray(changesOrGoalSeconds)) {
    return computeStudyDoneDatesByGoal(rows, changesOrGoalSeconds);
  }
  const fixedGoalMinutes =
    typeof changesOrGoalSeconds === "number" ? changesOrGoalSeconds / 60 : undefined;
  const fallbackChanges: StudyGoalChange[] =
    fixedGoalMinutes !== undefined
      ? [{ effectiveFrom: "1970-01-01", minutes: fixedGoalMinutes }]
      : [];
  return computeStudyDoneDatesByGoal(rows, fallbackChanges);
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

function monthBounds(month: string): { start: string; end: string } {
  const [yStr, mStr] = month.split("-");
  const year = Number(yStr);
  const mon = Number(mStr);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end:   `${month}-${String(lastDay).padStart(2, "0")}`,
  };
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

  const dayStatuses = getDayStatuses(
    doneDates,
    offWeekdays,
    startStr,
    endStr,
    GRACE_DAYS_PER_MONTH,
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
    planned_seconds:  row.plannedSeconds ?? null,
    flags:            row.flags ?? {},
  };
}

function pickPendingGoal(changes: StudyGoalChange[], today: string): PendingStudyGoal | null {
  let pending: StudyGoalChange | null = null;
  for (const c of changes) {
    if (c.effectiveFrom > today) {
      if (!pending || c.effectiveFrom > pending.effectiveFrom) {
        pending = c;
      }
    }
  }
  return pending ? { minutes: pending.minutes, effectiveFrom: pending.effectiveFrom } : null;
}

// ─── DB loaders ───────────────────────────────────────────────────────────────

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

async function loadGoalChanges(userId: string): Promise<StudyGoalChange[]> {
  const rows = await withDbRetry(() =>
    db
      .select({
        effectiveFrom: studyGoalChanges.effectiveFrom,
        minutes:       studyGoalChanges.minutes,
      })
      .from(studyGoalChanges)
      .where(eq(studyGoalChanges.userId, userId))
      .orderBy(asc(studyGoalChanges.effectiveFrom)),
  );
  return rows;
}

// ─── Goal endpoint ────────────────────────────────────────────────────────────

export async function setStudyGoal(
  userId: string,
  rawMinutes: unknown,
): Promise<
  | { statusCode: 200; body: { currentGoalMinutes: number; pendingGoal: PendingStudyGoal | null } }
  | { statusCode: 400; body: { error: { code: "INVALID_GOAL"; message: string } } }
> {
  if (
    typeof rawMinutes !== "number" ||
    !Number.isInteger(rawMinutes) ||
    rawMinutes < STUDY_GOAL_MIN_MINUTES ||
    rawMinutes > STUDY_GOAL_MAX_MINUTES ||
    rawMinutes % STUDY_GOAL_STEP_MINUTES !== 0
  ) {
    return {
      statusCode: 400,
      body: {
        error: {
          code: "INVALID_GOAL",
          message: `Goal must be an integer between ${STUDY_GOAL_MIN_MINUTES} and ${STUDY_GOAL_MAX_MINUTES} minutes in steps of ${STUDY_GOAL_STEP_MINUTES}.`,
        },
      },
    };
  }

  await ensureStudyHabit(userId);
  const today = todayInKolkata();
  const tomorrow = addDaysToDateStr(today, 1);

  await db
    .insert(studyGoalChanges)
    .values({
      userId,
      effectiveFrom: tomorrow,
      minutes:       rawMinutes,
    })
    .onConflictDoUpdate({
      target: [studyGoalChanges.userId, studyGoalChanges.effectiveFrom],
      set:    { minutes: rawMinutes },
    })
    .returning();

  const changes = await loadGoalChanges(userId);
  const currentGoalMinutes = getGoalMinutesForDate(changes, today);
  const pendingGoal = pickPendingGoal(changes, today);

  return {
    statusCode: 200,
    body: {
      currentGoalMinutes,
      pendingGoal,
    },
  };
}

// ─── Summary builder ──────────────────────────────────────────────────────────

async function computeSummaryAndStreak(
  userId: string,
  studyHabit: Habit,
  today: string,
): Promise<{ summary: StudySummary; streak: StreakResult }> {
  const [rows, goalChanges] = await Promise.all([
    withDbRetry(() =>
      db
        .select({
          dayIst:          studySessions.dayIst,
          verifiedSeconds: studySessions.verifiedSeconds,
        })
        .from(studySessions)
        .where(eq(studySessions.userId, userId)),
    ),
    loadGoalChanges(userId),
  ]);

  let todayVerifiedSeconds = 0;
  let sessionsToday = 0;
  for (const r of rows) {
    if (r.dayIst === today) {
      todayVerifiedSeconds += r.verifiedSeconds;
      sessionsToday += 1;
    }
  }

  const goalMinutes = getGoalMinutesForDate(goalChanges, today);
  const todayGoalSeconds = goalMinutes * 60;
  const remainingSeconds = Math.max(0, todayGoalSeconds - todayVerifiedSeconds);
  const pendingGoal = pickPendingGoal(goalChanges, today);

  const offWeekdays = (studyHabit.offWeekdays as number[]) ?? [];
  const doneDates = computeStudyDoneDatesByGoal(rows, goalChanges);
  const streak = computeStreak(doneDates, today, offWeekdays);
  const weekStatus = buildWeekStatus(today, doneDates, offWeekdays);

  const summary: StudySummary = {
    todayVerifiedSeconds,
    goalSeconds:             todayGoalSeconds,
    todayGoalSeconds,
    goalMinutes,
    pendingGoal,
    goalMet:                 todayVerifiedSeconds >= todayGoalSeconds,
    sessionsToday,
    remainingSeconds,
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

// ─── Month history endpoint ───────────────────────────────────────────────────

export async function getStudyHistory(
  userId: string,
  month: string,
): Promise<
  | { statusCode: 200; cacheControl: string; body: StudyHistoryResponse }
  | { statusCode: 400; body: { error: "INVALID_MONTH" } | { error: "MONTH_OUT_OF_RANGE"; firstMonth: string; currentMonth: string } }
> {
  if (!MONTH_REGEX.test(month)) {
    return { statusCode: 400, body: { error: "INVALID_MONTH" } };
  }

  await ensureStudyHabit(userId);
  const today = todayInKolkata();
  const currentMonth = today.slice(0, 7);

  const [rows, goalChanges] = await Promise.all([
    withDbRetry(() =>
      db
        .select({
          dayIst:          studySessions.dayIst,
          verifiedSeconds: studySessions.verifiedSeconds,
        })
        .from(studySessions)
        .where(eq(studySessions.userId, userId))
        .orderBy(asc(studySessions.dayIst)),
    ),
    loadGoalChanges(userId),
  ]);

  const firstMonth = rows.length > 0 ? rows[0]!.dayIst.slice(0, 7) : currentMonth;
  if (month < firstMonth || month > currentMonth) {
    return {
      statusCode: 400,
      body: { error: "MONTH_OUT_OF_RANGE", firstMonth, currentMonth },
    };
  }

  const { start: monthStart, end: monthEnd } = monthBounds(month);
  const dailyTotals = new Map<string, number>();
  let totalSeconds = 0;
  let longestSessionSeconds = 0;

  for (const r of rows) {
    dailyTotals.set(r.dayIst, (dailyTotals.get(r.dayIst) ?? 0) + r.verifiedSeconds);
    if (r.dayIst >= monthStart && r.dayIst <= monthEnd) {
      totalSeconds += r.verifiedSeconds;
      if (r.verifiedSeconds > longestSessionSeconds) {
        longestSessionSeconds = r.verifiedSeconds;
      }
    }
  }

  const doneDates = computeStudyDoneDatesByGoal(rows, goalChanges);
  const doneSet = new Set(doneDates);

  // Study has no rest days (offWeekdays = [])
  const rawStatuses = getDayStatuses(
    doneDates,
    [],
    monthStart,
    monthEnd,
    GRACE_DAYS_PER_MONTH,
    today,
  );

  let done = 0;
  let grace = 0;
  let missed = 0;
  let bestRunInMonth = 0;
  let running = 0;

  const days: StudyHistoryDay[] = rawStatuses.map((entry) => {
    const status: StudyHistoryDay["status"] =
      entry.status === "rest" ? "none" : entry.status;
    if (status === "done") {
      done += 1;
      running += 1;
      if (running > bestRunInMonth) bestRunInMonth = running;
    } else if (status === "grace") {
      grace += 1;
      running += 1;
      if (running > bestRunInMonth) bestRunInMonth = running;
    } else {
      if (status === "missed") missed += 1;
      running = 0;
    }

    return {
      date:            entry.date,
      status,
      verifiedSeconds: dailyTotals.get(entry.date) ?? 0,
      goalSeconds:     getGoalMinutesForDate(goalChanges, entry.date) * 60,
    };
  });

  const todayPending = month === currentMonth && !doneSet.has(today);
  const cacheControl = month < currentMonth ? "private, max-age=60" : "no-store";

  return {
    statusCode: 200,
    cacheControl,
    body: {
      month,
      firstMonth,
      currentMonth,
      todayPending,
      days,
      stats: {
        done,
        grace,
        missed,
        totalSeconds,
        longestSessionSeconds,
        bestRunInMonth,
      },
    },
  };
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
      plannedSeconds:    body.plannedSeconds,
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
        plannedSeconds:  v.plannedSeconds,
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
