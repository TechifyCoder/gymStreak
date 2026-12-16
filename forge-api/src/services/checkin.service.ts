/**
 * Anti-cheat two-step check-in service (Start -> Complete).
 *
 * Rules:
 *   - Server clock decides every timestamp and duration (never trust phone clock).
 *   - Midnight rule: a workout belongs to the Asia/Kolkata date of its START.
 *     Completing a started workout from yesterday is allowed until 03:00 IST.
 *   - Rejected MOCK_LOCATION and LOW_ACCURACY attempts during Complete increment
 *     counters on checkins.flags without ever logging coordinates.
 *   - Only rows with status = 'completed' count for streaks, summary, badges,
 *     history, and stats.
 */
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { withDbRetry } from "../db/retry";
import { checkins, habits, type Checkin, type CheckinStatus } from "../db/schema";
import {
  MAX_ACCURACY_METERS,
  MAX_CLOCK_DRIFT_SECONDS,
  MIDNIGHT_COMPLETE_CUTOFF_HOUR_IST,
  MIN_STAY_MINUTES,
  OFFLINE_FUTURE_SKEW_SECONDS,
  OFFLINE_SYNC_MAX_HOURS,
} from "../config/checkin";
import {
  addDaysToDateStr,
  dateStringInKolkata,
  hourInKolkata,
  serverNow,
  todayInKolkata,
  weekdayOf,
} from "../lib/date";
import { haversineMetres } from "../lib/haversine";
import {
  validateLocation,
  type LocationErrorCode,
} from "../lib/locationValidation";
import { logger } from "../lib/logger";
import { computeStreak } from "../lib/streak";
import { AppError } from "../middleware/errorHandler";
import { awardBadges } from "./badges.service";

// ─── Shared request schema (supports both new and legacy field names) ────────

export const locationPayloadSchema = z
  .object({
    latitude:    z.number().min(-90).max(90).optional(),
    longitude:   z.number().min(-180).max(180).optional(),
    accuracy:    z.number().min(0).optional(),
    timestamp:   z.number().finite().optional(),
    timestampMs: z.number().finite().optional(),
    mocked:      z.boolean().optional(),
    // Legacy aliases for older app builds
    lat:         z.number().min(-90).max(90).optional(),
    lng:         z.number().min(-180).max(180).optional(),
    accuracyM:   z.number().min(0).optional(),
  })
  .refine(
    (d) => (d.latitude ?? d.lat) !== undefined && (d.longitude ?? d.lng) !== undefined,
    { message: "latitude and longitude are required" },
  );

export type LocationPayloadInput = z.infer<typeof locationPayloadSchema>;

export interface StartCheckinPayload {
  status:         CheckinStatus;
  startedAt:      string;
  canCompleteAt:  string;
  minStayMinutes: number;
}

export interface ServiceResult<T> {
  statusCode: number;
  body:       T;
}

export interface LocationErrorBody {
  error: {
    code:            LocationErrorCode;
    message:         string;
    distanceMeters?: number;
    radiusM?:        number;
  };
}

export interface TooEarlyErrorBody {
  error: {
    code:             "TOO_EARLY";
    message:          string;
    remainingSeconds: number;
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resolveStartedAt(row: Checkin): Date {
  return row.startedAt ?? row.checkedAt ?? row.createdAt;
}

function buildCanCompleteAt(startedAt: Date): Date {
  return new Date(startedAt.getTime() + MIN_STAY_MINUTES * 60_000);
}

function toStartPayload(row: Checkin): StartCheckinPayload {
  const startedAt = resolveStartedAt(row);
  const canCompleteAt = buildCanCompleteAt(startedAt);
  return {
    status:         row.status,
    startedAt:      startedAt.toISOString(),
    canCompleteAt:  canCompleteAt.toISOString(),
    minStayMinutes: MIN_STAY_MINUTES,
  };
}

function buildLocationErrorBody(
  code: LocationErrorCode,
  radiusM: number,
  distanceMeters?: number,
): LocationErrorBody {
  switch (code) {
    case "MOCK_LOCATION":
      return {
        error: {
          code,
          message: "Mocked location detected. Disable fake GPS apps and try again.",
        },
      };
    case "LOW_ACCURACY":
      return {
        error: {
          code,
          message: "GPS accuracy is too low. Move to an open area, wait a few seconds, and try again.",
        },
      };
    case "STALE_LOCATION":
      return {
        error: {
          code,
          message: "Location reading is outdated. Wait for a fresh GPS fix and try again.",
        },
      };
    case "NOT_IN_RADIUS":
      return {
        error: {
          code,
          message: `You are ${distanceMeters ?? 0}m from the gym (allowed: ${radiusM}m). Move closer and try again.`,
          distanceMeters,
          radiusM,
        },
      };
  }
}

async function loadGymHabit(userId: string) {
  const habitRows = await withDbRetry(() =>
    db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.slug, "gym"))),
  );
  const habit = habitRows[0];
  if (!habit) {
    throw new AppError(404, "HABIT_NOT_FOUND", "Gym habit not found");
  }
  return habit;
}

async function findRowForDate(
  userId: string,
  habitId: string,
  dateStr: string,
): Promise<Checkin | null> {
  const rows = await withDbRetry(() =>
    db
      .select()
      .from(checkins)
      .where(
        and(
          eq(checkins.userId, userId),
          eq(checkins.habitId, habitId),
          eq(checkins.checkinDate, dateStr),
        ),
      ),
  );
  return rows[0] ?? null;
}

/**
 * Finds today's check-in row, or (before 03:00 IST) yesterday's open 'started' row.
 * Implements the midnight rule: a workout belongs to the IST date of its start,
 * and completing it is allowed until 03:00 IST of the following day.
 */
export async function findActiveCheckinRow(
  userId: string,
  habitId: string,
  now: Date,
  today: string = todayInKolkata(),
): Promise<Checkin | null> {
  const todayRow = await findRowForDate(userId, habitId, today);
  if (todayRow) return todayRow;

  if (hourInKolkata(now) < MIDNIGHT_COMPLETE_CUTOFF_HOUR_IST) {
    const yesterday = addDaysToDateStr(today, -1);
    const yesterdayRow = await findRowForDate(userId, habitId, yesterday);
    if (yesterdayRow && yesterdayRow.status === "started") {
      return yesterdayRow;
    }
  }

  return null;
}

async function incrementRejectionFlag(
  checkinId: string,
  code: "MOCK_LOCATION" | "LOW_ACCURACY",
): Promise<void> {
  const flagKey = code === "MOCK_LOCATION" ? "rejectedMock" : "rejectedLowAccuracy";
  await db
    .update(checkins)
    .set({
      flags: sql`jsonb_set(COALESCE(${checkins.flags}, '{}'::jsonb), ARRAY[${flagKey}], to_jsonb(COALESCE((${checkins.flags}->>${flagKey})::int, 0) + 1))`,
    })
    .where(eq(checkins.id, checkinId));
}

function isRestDay(dateStr: string, offWeekdays: number[]): boolean {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  const middayIST = new Date(Date.UTC(y, m - 1, d, 6, 30, 0));
  return offWeekdays.includes(weekdayOf(middayIST));
}

// ─── START step (POST /api/v1/checkins) ───────────────────────────────────────

export async function startCheckin(
  userId: string,
  payload: LocationPayloadInput,
): Promise<ServiceResult<StartCheckinPayload | LocationErrorBody>> {
  const habit = await loadGymHabit(userId);

  if (habit.locationLat === null || habit.locationLng === null) {
    throw new AppError(
      409,
      "GYM_LOCATION_NOT_SET",
      "Your gym location is not set. Stand inside your gym and save your location first.",
    );
  }

  const now = serverNow();
  const today = todayInKolkata();

  // Idempotent: if today already has a row ('started' or 'completed'), return it as-is
  const existing = await findRowForDate(userId, habit.id, today);
  if (existing) {
    return { statusCode: 200, body: toStartPayload(existing) };
  }

  if (isRestDay(today, habit.offWeekdays as number[])) {
    throw new AppError(
      409,
      "REST_DAY",
      "Today is a rest day. No check-in needed — enjoy the break!",
    );
  }

  const latitude = payload.latitude ?? payload.lat!;
  const longitude = payload.longitude ?? payload.lng!;
  const accuracy = payload.accuracy ?? payload.accuracyM;
  const timestampMs = payload.timestamp ?? payload.timestampMs;

  const loc = validateLocation(
    { latitude, longitude, accuracy, timestampMs, mocked: payload.mocked },
    { lat: habit.locationLat, lng: habit.locationLng, radiusM: habit.radiusM },
    now.getTime(),
  );

  if (!loc.ok) {
    // Never log coordinates
    logger.warn(
      { type: "CHECKIN_REJECTED", step: "start", code: loc.code, userId, habitId: habit.id },
      `Check-in start rejected: ${loc.code}`,
    );
    return {
      statusCode: 422,
      body: buildLocationErrorBody(loc.code, habit.radiusM, loc.distanceMeters),
    };
  }

  try {
    const inserted = await db
      .insert(checkins)
      .values({
        userId,
        habitId:        habit.id,
        checkinDate:    today,
        checkedAt:      now,
        lat:            latitude,
        lng:            longitude,
        accuracyM:      accuracy ?? null,
        distanceM:      loc.distanceMeters,
        valid:          true,
        status:         "started",
        startedAt:      now,
        completedAt:    null,
        startDistanceM: loc.distanceMeters,
        startAccuracyM: accuracy ?? null,
        flags:          {},
      })
      .returning();

    const row = inserted[0];
    if (!row) {
      throw new AppError(500, "DB_ERROR", "Failed to start check-in");
    }

    return { statusCode: 201, body: toStartPayload(row) };
  } catch (dbErr) {
    const pgErr = dbErr as Error & { code?: string };
    if (pgErr.code === "23505") {
      // Concurrent start race -> return existing row idempotently
      const winner = await findRowForDate(userId, habit.id, today);
      if (winner) {
        return { statusCode: 200, body: toStartPayload(winner) };
      }
      throw new AppError(409, "ALREADY_CHECKED_IN", "Check-in already exists for today.");
    }
    logger.error({ err: String(dbErr) }, "Unexpected DB error starting check-in");
    throw dbErr;
  }
}

// ─── COMPLETE step (POST /api/v1/habits/gym/checkin/complete) ──────────────────

export interface CompleteCheckinSuccessBody {
  checkin: {
    id:          string;
    checkinDate: string;
    distanceM:   number | null;
    accuracyM:   number | null;
    valid:       boolean;
  };
  distanceM:            number;
  currentStreak:        number;
  justReachedMilestone: number | null;
  newBadges:            number[];
}

export async function completeCheckin(
  userId: string,
  payload: LocationPayloadInput,
): Promise<ServiceResult<CompleteCheckinSuccessBody | LocationErrorBody | TooEarlyErrorBody>> {
  const habit = await loadGymHabit(userId);

  if (habit.locationLat === null || habit.locationLng === null) {
    throw new AppError(
      409,
      "GYM_LOCATION_NOT_SET",
      "Your gym location is not set. Stand inside your gym and save your location first.",
    );
  }

  const now = serverNow();
  const today = todayInKolkata();
  const row = await findActiveCheckinRow(userId, habit.id, now, today);

  if (!row) {
    throw new AppError(
      409,
      "NOT_STARTED",
      "Start your gym check-in first before completing it.",
    );
  }

  if (row.status === "completed") {
    throw new AppError(
      409,
      "ALREADY_COMPLETED",
      "Today's check-in is already completed.",
    );
  }

  const startedAt = resolveStartedAt(row);
  const canCompleteAt = buildCanCompleteAt(startedAt);
  if (now.getTime() < canCompleteAt.getTime()) {
    const remainingSeconds = Math.max(
      1,
      Math.ceil((canCompleteAt.getTime() - now.getTime()) / 1000),
    );
    return {
      statusCode: 409,
      body: {
        error: {
          code: "TOO_EARLY",
          message: `Stay at the gym for at least ${MIN_STAY_MINUTES} minutes before completing check-in.`,
          remainingSeconds,
        },
      },
    };
  }

  const latitude = payload.latitude ?? payload.lat!;
  const longitude = payload.longitude ?? payload.lng!;
  const accuracy = payload.accuracy ?? payload.accuracyM;
  const timestampMs = payload.timestamp ?? payload.timestampMs;

  const loc = validateLocation(
    { latitude, longitude, accuracy, timestampMs, mocked: payload.mocked },
    { lat: habit.locationLat, lng: habit.locationLng, radiusM: habit.radiusM },
    now.getTime(),
  );

  if (!loc.ok) {
    if (loc.code === "MOCK_LOCATION" || loc.code === "LOW_ACCURACY") {
      try {
        await incrementRejectionFlag(row.id, loc.code);
      } catch (flagErr) {
        logger.warn(
          { type: "CHECKIN_FLAG_ERROR", checkinId: row.id, code: loc.code, err: String(flagErr) },
          "Failed to increment rejection flag (continuing)",
        );
      }
    }
    // Never log coordinates
    logger.warn(
      {
        type:      "CHECKIN_REJECTED",
        step:      "complete",
        code:      loc.code,
        userId,
        habitId:   habit.id,
        checkinId: row.id,
      },
      `Check-in complete rejected: ${loc.code}`,
    );
    return {
      statusCode: 422,
      body: buildLocationErrorBody(loc.code, habit.radiusM, loc.distanceMeters),
    };
  }

  const updatedRows = await db
    .update(checkins)
    .set({
      status:       "completed",
      completedAt:  now,
      checkedAt:    now,
      endDistanceM: loc.distanceMeters,
      endAccuracyM: accuracy ?? null,
      distanceM:    loc.distanceMeters,
      accuracyM:    accuracy ?? null,
    })
    .where(and(eq(checkins.id, row.id), eq(checkins.status, "started")))
    .returning();

  const updated = updatedRows[0];
  if (!updated) {
    throw new AppError(
      409,
      "ALREADY_COMPLETED",
      "Today's check-in is already completed.",
    );
  }

  // Only completed rows count toward streaks and milestone badges.
  // Midnight rule: evaluate against updated.checkinDate (the IST date of start)
  // so a workout started at 23:55 and completed at 00:20 counts for the START date.
  const allRows = await withDbRetry(() =>
    db
      .select({ checkinDate: checkins.checkinDate })
      .from(checkins)
      .where(
        and(
          eq(checkins.userId, userId),
          eq(checkins.habitId, habit.id),
          eq(checkins.valid, true),
          eq(checkins.status, "completed"),
        ),
      ),
  );
  const allDates = allRows.map((r) => r.checkinDate);
  const streak = computeStreak(allDates, updated.checkinDate, habit.offWeekdays as number[]);

  // Award milestone badges inside an isolated try/catch so a badge error
  // can NEVER make a saved check-in fail.
  let newBadges: number[] = [];
  try {
    newBadges = await awardBadges(userId, habit.id, streak);
  } catch (badgeErr) {
    logger.error(
      {
        type:    "BADGE_AWARD_ERROR",
        userId,
        habitId: habit.id,
        err:     badgeErr instanceof Error ? badgeErr.message : String(badgeErr),
        stack:   badgeErr instanceof Error ? badgeErr.stack : undefined,
      },
      "Failed to award badges after check-in complete (continuing)",
    );
  }

  return {
    statusCode: 201,
    body: {
      checkin: {
        id:          updated.id,
        checkinDate: updated.checkinDate,
        distanceM:   updated.distanceM,
        accuracyM:   updated.accuracyM,
        valid:       updated.valid,
      },
      distanceM:            loc.distanceMeters,
      currentStreak:        streak.currentStreak,
      justReachedMilestone: streak.justReachedMilestone,
      newBadges,
    },
  };
}

// ─── OFFLINE check-in (POST /api/v1/habits/gym/checkin/offline) ───────────────

const offlinePointSchema = z.object({
  latitude:    z.number().finite().min(-90).max(90),
  longitude:   z.number().finite().min(-180).max(180),
  accuracy:    z.number().finite().min(0).nullish(),
  timestampMs: z.number().finite(),
  mocked:      z.boolean().optional(),
});

export const offlineCheckinSchema = z.object({
  id:                z.string().uuid(),
  start:             offlinePointSchema,
  complete:          offlinePointSchema,
  clockDriftSeconds: z.number().finite(),
});

export interface OfflineErrorBody {
  error: {
    code:
      | "BAD_PAYLOAD"
      | "MOCK_LOCATION"
      | "LOW_ACCURACY"
      | "NOT_IN_RADIUS"
      | "BAD_TIMES"
      | "TOO_EARLY"
      | "SYNC_TOO_LATE"
      | "ALREADY_COMPLETED"
      | "REST_DAY"
      | "GYM_LOCATION_NOT_SET";
    message:           string;
    distanceMeters?:   number;
    radiusM?:          number;
    remainingSeconds?: number;
  };
}

async function findExistingOfflineRow(userId: string, offlineId: string): Promise<Checkin | null> {
  const byPk = await withDbRetry(() =>
    db
      .select()
      .from(checkins)
      .where(and(eq(checkins.userId, userId), eq(checkins.id, offlineId))),
  );
  if (byPk[0]) return byPk[0];

  const byFlag = await withDbRetry(() =>
    db
      .select()
      .from(checkins)
      .where(and(eq(checkins.userId, userId), sql`${checkins.flags}->>'offlineId' = ${offlineId}`)),
  );
  return byFlag[0] ?? null;
}

export async function offlineCheckin(
  userId: string,
  rawBody: unknown,
  userCreatedAt?: Date,
): Promise<ServiceResult<CompleteCheckinSuccessBody | OfflineErrorBody>> {
  // a) BAD_PAYLOAD: missing or non-numeric fields
  const parsed = offlineCheckinSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:    "BAD_PAYLOAD",
          message: parsed.error.errors[0]?.message ?? "Invalid offline check-in payload.",
        },
      },
    };
  }

  const { id, start, complete, clockDriftSeconds } = parsed.data;
  const habit = await loadGymHabit(userId);

  if (habit.locationLat === null || habit.locationLng === null) {
    return {
      statusCode: 409,
      body: {
        error: {
          code:    "GYM_LOCATION_NOT_SET",
          message: "Your gym location is not set. Stand inside your gym and save your location first.",
        },
      },
    };
  }

  // Idempotent: if this offline id already exists for the user, return 200 with stored result
  const alreadySaved = await findExistingOfflineRow(userId, id);
  if (alreadySaved) {
    const allRows = await withDbRetry(() =>
      db
        .select({ checkinDate: checkins.checkinDate })
        .from(checkins)
        .where(
          and(
            eq(checkins.userId, userId),
            eq(checkins.habitId, habit.id),
            eq(checkins.valid, true),
            eq(checkins.status, "completed"),
          ),
        ),
    );
    const streak = computeStreak(
      allRows.map((r) => r.checkinDate),
      alreadySaved.checkinDate,
      habit.offWeekdays as number[],
    );
    return {
      statusCode: 200,
      body: {
        checkin: {
          id:          alreadySaved.id,
          checkinDate: alreadySaved.checkinDate,
          distanceM:   alreadySaved.distanceM,
          accuracyM:   alreadySaved.accuracyM,
          valid:       alreadySaved.valid,
        },
        distanceM:            alreadySaved.distanceM ?? 0,
        currentStreak:        streak.currentStreak,
        justReachedMilestone: streak.justReachedMilestone,
        newBadges:            [],
      },
    };
  }

  // b) MOCK_LOCATION
  if (start.mocked === true || complete.mocked === true) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:    "MOCK_LOCATION",
          message: "Mocked location detected. Disable fake GPS apps and try again.",
        },
      },
    };
  }

  // c) LOW_ACCURACY
  if (
    start.accuracy == null ||
    start.accuracy > MAX_ACCURACY_METERS ||
    complete.accuracy == null ||
    complete.accuracy > MAX_ACCURACY_METERS
  ) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:    "LOW_ACCURACY",
          message: "GPS accuracy is too low. Move to an open area, wait a few seconds, and try again.",
        },
      },
    };
  }

  // d) NOT_IN_RADIUS (same haversine formula & gym location as live check-in)
  const rawStartDist = haversineMetres(start.latitude, start.longitude, habit.locationLat, habit.locationLng);
  const startDistanceM = Math.round(rawStartDist);
  if (rawStartDist > habit.radiusM) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:           "NOT_IN_RADIUS",
          message:        `Start point is ${startDistanceM}m from the gym (allowed: ${habit.radiusM}m).`,
          distanceMeters: startDistanceM,
          radiusM:        habit.radiusM,
        },
      },
    };
  }

  const rawEndDist = haversineMetres(complete.latitude, complete.longitude, habit.locationLat, habit.locationLng);
  const endDistanceM = Math.round(rawEndDist);
  if (rawEndDist > habit.radiusM) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:           "NOT_IN_RADIUS",
          message:        `Complete point is ${endDistanceM}m from the gym (allowed: ${habit.radiusM}m).`,
          distanceMeters: endDistanceM,
          radiusM:        habit.radiusM,
        },
      },
    };
  }

  // e) BAD_TIMES: complete <= start, either > 60s in future, or start before user's first allowed date
  const nowMs = serverNow().getTime();
  const futureLimitMs = nowMs + OFFLINE_FUTURE_SKEW_SECONDS * 1000;
  const startDate = new Date(start.timestampMs);
  const completeDate = new Date(complete.timestampMs);
  const startDateIST = dateStringInKolkata(startDate);
  const firstAllowedIST = userCreatedAt ? dateStringInKolkata(userCreatedAt) : null;

  if (
    complete.timestampMs <= start.timestampMs ||
    start.timestampMs > futureLimitMs ||
    complete.timestampMs > futureLimitMs ||
    (firstAllowedIST !== null && startDateIST < firstAllowedIST)
  ) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:    "BAD_TIMES",
          message: "Offline check-in timestamps are invalid.",
        },
      },
    };
  }

  // f) TOO_EARLY: GPS duration < MIN_STAY_MINUTES
  const minStayMs = MIN_STAY_MINUTES * 60_000;
  const stayedMs = complete.timestampMs - start.timestampMs;
  if (stayedMs < minStayMs) {
    const remainingSeconds = Math.max(1, Math.ceil((minStayMs - stayedMs) / 1000));
    return {
      statusCode: 400,
      body: {
        error: {
          code:             "TOO_EARLY",
          message:          `Stay at the gym for at least ${MIN_STAY_MINUTES} minutes before completing check-in.`,
          remainingSeconds,
        },
      },
    };
  }

  // g) SYNC_TOO_LATE: server now - complete.timestampMs > OFFLINE_SYNC_MAX_HOURS
  if (nowMs - complete.timestampMs > OFFLINE_SYNC_MAX_HOURS * 3_600_000) {
    return {
      statusCode: 400,
      body: {
        error: {
          code:    "SYNC_TOO_LATE",
          message: `Offline check-ins must be synced within ${OFFLINE_SYNC_MAX_HOURS} hours.`,
        },
      },
    };
  }

  // h) Rest-day and one-per-day rules (workout belongs to IST date of start.timestampMs)
  const existingForDate = await findRowForDate(userId, habit.id, startDateIST);
  if (existingForDate && existingForDate.status === "completed") {
    return {
      statusCode: 409,
      body: {
        error: {
          code:    "ALREADY_COMPLETED",
          message: "Check-in for that date is already completed.",
        },
      },
    };
  }

  if (!existingForDate && isRestDay(startDateIST, habit.offWeekdays as number[])) {
    return {
      statusCode: 409,
      body: {
        error: {
          code:    "REST_DAY",
          message: "That date is a rest day. No check-in needed — enjoy the break!",
        },
      },
    };
  }

  const hasClockDrift = Math.abs(clockDriftSeconds) > MAX_CLOCK_DRIFT_SECONDS;
  let stored: Checkin;

  if (existingForDate && existingForDate.status === "started") {
    // Convert live 'started' row to 'completed' using offline data
    const convertedRows = await db
      .update(checkins)
      .set({
        status:         "completed",
        startedAt:      startDate,
        completedAt:    completeDate,
        checkedAt:      completeDate,
        lat:            complete.latitude,
        lng:            complete.longitude,
        startDistanceM,
        endDistanceM,
        startAccuracyM: start.accuracy,
        endAccuracyM:   complete.accuracy,
        distanceM:      endDistanceM,
        accuracyM:      complete.accuracy,
        flags: {
          ...(existingForDate.flags ?? {}),
          offline:   true,
          offlineId: id,
          ...(hasClockDrift ? { clockDrift: true } : {}),
        },
      })
      .where(and(eq(checkins.id, existingForDate.id), eq(checkins.status, "started")))
      .returning();

    const converted = convertedRows[0];
    if (!converted) {
      return {
        statusCode: 409,
        body: {
          error: {
            code:    "ALREADY_COMPLETED",
            message: "Check-in for that date is already completed.",
          },
        },
      };
    }
    stored = converted;
  } else {
    try {
      const inserted = await db
        .insert(checkins)
        .values({
          id,
          userId,
          habitId:        habit.id,
          checkinDate:    startDateIST,
          checkedAt:      completeDate,
          lat:            complete.latitude,
          lng:            complete.longitude,
          accuracyM:      complete.accuracy,
          distanceM:      endDistanceM,
          valid:          true,
          status:         "completed",
          startedAt:      startDate,
          completedAt:    completeDate,
          startDistanceM,
          endDistanceM,
          startAccuracyM: start.accuracy,
          endAccuracyM:   complete.accuracy,
          flags: {
            offline: true,
            ...(hasClockDrift ? { clockDrift: true } : {}),
          },
        })
        .returning();

      const row = inserted[0];
      if (!row) {
        throw new AppError(500, "DB_ERROR", "Failed to save offline check-in");
      }
      stored = row;
    } catch (dbErr) {
      const pgErr = dbErr as Error & { code?: string };
      if (pgErr.code === "23505") {
        const dupOffline = await findExistingOfflineRow(userId, id);
        if (dupOffline) {
          const allRows = await withDbRetry(() =>
            db
              .select({ checkinDate: checkins.checkinDate })
              .from(checkins)
              .where(
                and(
                  eq(checkins.userId, userId),
                  eq(checkins.habitId, habit.id),
                  eq(checkins.valid, true),
                  eq(checkins.status, "completed"),
                ),
              ),
          );
          const s = computeStreak(
            allRows.map((r) => r.checkinDate),
            dupOffline.checkinDate,
            habit.offWeekdays as number[],
          );
          return {
            statusCode: 200,
            body: {
              checkin: {
                id:          dupOffline.id,
                checkinDate: dupOffline.checkinDate,
                distanceM:   dupOffline.distanceM,
                accuracyM:   dupOffline.accuracyM,
                valid:       dupOffline.valid,
              },
              distanceM:            dupOffline.distanceM ?? 0,
              currentStreak:        s.currentStreak,
              justReachedMilestone: s.justReachedMilestone,
              newBadges:            [],
            },
          };
        }
        return {
          statusCode: 409,
          body: {
            error: {
              code:    "ALREADY_COMPLETED",
              message: "Check-in for that date is already completed.",
            },
          },
        };
      }
      logger.error({ err: String(dbErr) }, "Unexpected DB error saving offline check-in");
      throw dbErr;
    }
  }

  const allRows = await withDbRetry(() =>
    db
      .select({ checkinDate: checkins.checkinDate })
      .from(checkins)
      .where(
        and(
          eq(checkins.userId, userId),
          eq(checkins.habitId, habit.id),
          eq(checkins.valid, true),
          eq(checkins.status, "completed"),
        ),
      ),
  );
  const streak = computeStreak(
    allRows.map((r) => r.checkinDate),
    stored.checkinDate,
    habit.offWeekdays as number[],
  );

  let newBadges: number[] = [];
  try {
    newBadges = await awardBadges(userId, habit.id, streak);
  } catch (badgeErr) {
    logger.error(
      {
        type:    "BADGE_AWARD_ERROR",
        userId,
        habitId: habit.id,
        err:     badgeErr instanceof Error ? badgeErr.message : String(badgeErr),
        stack:   badgeErr instanceof Error ? badgeErr.stack : undefined,
      },
      "Failed to award badges after offline check-in (continuing)",
    );
  }

  return {
    statusCode: 201,
    body: {
      checkin: {
        id:          stored.id,
        checkinDate: stored.checkinDate,
        distanceM:   stored.distanceM,
        accuracyM:   stored.accuracyM,
        valid:       stored.valid,
      },
      distanceM:            endDistanceM,
      currentStreak:        streak.currentStreak,
      justReachedMilestone: streak.justReachedMilestone,
      newBadges,
    },
  };
}
