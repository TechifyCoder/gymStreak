import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { eq, and, asc, lte } from "drizzle-orm";
import { db } from "../../db/client";
import { withDbRetry } from "../../db/retry";
import { habits, checkins } from "../../db/schema";
import { MIN_STAY_MINUTES, OFFLINE_SYNC_MAX_HOURS } from "../../config/checkin";
import { GRACE_DAYS_PER_MONTH } from "../../config/streak";
import { requireAuth } from "../../middleware/auth";
import { AppError } from "../../middleware/errorHandler";
import { serverNow, todayInKolkata, weekdayOf } from "../../lib/date";
import { computeStreak, getDayStatuses, weekdayOfStr } from "../../lib/streak";
import { getBadgesPayload } from "../../services/badges.service";
import {
  completeCheckin,
  findActiveCheckinRow,
  locationPayloadSchema,
  offlineCheckin,
} from "../../services/checkin.service";
import { computeStats } from "../../stats/computeStats";

const router = Router();

// All routes require auth
router.use(requireAuth);

// ─── GET /api/v1/habits/gym ───────────────────────────────────────────────────

router.get(
  "/gym",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const rows = await withDbRetry(() =>
        db
          .select()
          .from(habits)
          .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym"))),
      );

      const habit = rows[0];
      if (!habit) {
        throw new AppError(404, "HABIT_NOT_FOUND", "Gym habit not found");
      }

      res.json({
        id:          habit.id,
        name:        habit.name,
        slug:        habit.slug,
        offWeekdays: habit.offWeekdays,
        locationLat: habit.locationLat,
        locationLng: habit.locationLng,
        radiusM:     habit.radiusM,
        hasLocation: habit.locationLat !== null && habit.locationLng !== null,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── PUT /api/v1/habits/gym/location ─────────────────────────────────────────

const locationSchema = z.object({
  lat:     z.number().min(-90).max(90),
  lng:     z.number().min(-180).max(180),
  radiusM: z.number().int().min(50).max(500).optional().default(150),
});

router.put(
  "/gym/location",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const parsed = locationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.errors[0]?.message ?? "Invalid location data",
        );
      }

      const { lat, lng, radiusM } = parsed.data;

      const rows = await db
        .update(habits)
        .set({ locationLat: lat, locationLng: lng, radiusM })
        .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym")))
        .returning();

      const habit = rows[0];
      if (!habit) {
        throw new AppError(404, "HABIT_NOT_FOUND", "Gym habit not found");
      }

      res.json({
        id:          habit.id,
        name:        habit.name,
        slug:        habit.slug,
        offWeekdays: habit.offWeekdays,
        locationLat: habit.locationLat,
        locationLng: habit.locationLng,
        radiusM:     habit.radiusM,
        hasLocation: habit.locationLat !== null && habit.locationLng !== null,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/habits/gym/summary ──────────────────────────────────────────

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

router.get(
  "/gym/summary",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;

      // Load gym habit
      const habitRows = await withDbRetry(() =>
        db
          .select()
          .from(habits)
          .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym"))),
      );
      const habit = habitRows[0];
      if (!habit) {
        throw new AppError(404, "HABIT_NOT_FOUND", "Gym habit not found");
      }

      // Load all completed checkin dates (uncompleted 'started' rows never count)
      const allCheckins = await withDbRetry(() =>
        db
          .select({ checkinDate: checkins.checkinDate })
          .from(checkins)
          .where(
            and(
              eq(checkins.userId, user.id),
              eq(checkins.habitId, habit.id),
              eq(checkins.valid, true),
              eq(checkins.status, "completed"),
            ),
          ),
      );
      const checkinDates = allCheckins.map((c) => c.checkinDate);

      // Compute streak
      const now = serverNow();
      const today = todayInKolkata();
      const offWeekdays = habit.offWeekdays as number[];
      const streak = computeStreak(checkinDates, today, offWeekdays);

      // Active check-in status (today's row, or yesterday's 'started' row before 03:00 IST)
      const activeRow = await findActiveCheckinRow(user.id, habit.id, now, today);
      const todayStatus: "none" | "started" | "completed" = activeRow
        ? activeRow.status
        : "none";
      const startedAtDate = activeRow
        ? activeRow.startedAt ?? activeRow.checkedAt ?? activeRow.createdAt
        : null;
      const canCompleteAtDate = startedAtDate
        ? new Date(startedAtDate.getTime() + MIN_STAY_MINUTES * 60_000)
        : null;

      // Build week strip (Mon–Sun for the current week)
      const todayDate = parseLocalDate(today);
      const todayWd = todayDate.getUTCDay(); // 0=Sun
      // daysSinceMonday: Mon=0, Tue=1 … Sun=6
      const daysSinceMonday = todayWd === 0 ? 6 : todayWd - 1;
      const monday = new Date(todayDate);
      monday.setUTCDate(monday.getUTCDate() - daysSinceMonday);

      const checkinSet = new Set(checkinDates);
      const forgivenSet = new Set(streak.forgivenDates);
      const offSet = new Set(offWeekdays);

      const week: Array<{ date: string; weekdayLabel: string; status: string }> = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setUTCDate(monday.getUTCDate() + i);
        const dateStr = fmtDate(d);
        const wd = d.getUTCDay();
        const label = WEEKDAY_LABELS[wd]!;

        let status: string;
        if (dateStr === today) {
          if (checkinSet.has(dateStr))         status = "done";
          else if (offSet.has(wd))             status = "rest";
          else                                  status = "today";
        } else if (dateStr > today) {
          status = offSet.has(wd) ? "rest" : "upcoming";
        } else {
          // Past day
          if (checkinSet.has(dateStr))          status = "done";
          else if (offSet.has(wd))              status = "rest";
          else if (forgivenSet.has(dateStr))    status = "grace";
          else                                  status = "missed";
        }

        week.push({ date: dateStr, weekdayLabel: label, status });
      }

      res.json({
        currentStreak:           streak.currentStreak,
        bestStreak:              streak.bestStreak,
        totalCheckins:           streak.totalCheckins,
        checkedInToday:          streak.checkedInToday,
        todayIsRestDay:          streak.todayIsRestDay,
        nextMilestone:           streak.nextMilestone,
        justReachedMilestone:    streak.justReachedMilestone,
        forgivenDates:           streak.forgivenDates,
        graceUsedThisMonth:      streak.graceUsedThisMonth,
        graceRemainingThisMonth: streak.graceRemainingThisMonth,
        graceAllowance:          streak.graceAllowance,
        todayMissOutcome:        streak.todayMissOutcome,
        todayStatus,
        startedAt:               startedAtDate ? startedAtDate.toISOString() : null,
        canCompleteAt:           canCompleteAtDate ? canCompleteAtDate.toISOString() : null,
        minStayMinutes:          MIN_STAY_MINUTES,
        offlineSyncMaxHours:     OFFLINE_SYNC_MAX_HOURS,
        hasLocation:             habit.locationLat !== null && habit.locationLng !== null,
        week,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /api/v1/habits/gym/checkin/complete ────────────────────────────────

router.post(
  "/gym/checkin/complete",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const parsed = locationPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.errors[0]?.message ?? "Invalid check-in location data",
        );
      }

      const result = await completeCheckin(user.id, parsed.data);
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /api/v1/habits/gym/checkin/offline ─────────────────────────────────

router.post(
  "/gym/checkin/offline",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const result = await offlineCheckin(user.id, req.body, user.createdAt);
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/habits/gym/history?month=YYYY-MM ───────────────────────────

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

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

router.get(
  "/gym/history",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const monthParam = req.query["month"];
      const month = typeof monthParam === "string" ? monthParam : "";

      if (!MONTH_REGEX.test(month)) {
        res.status(400).json({ error: "INVALID_MONTH" });
        return;
      }

      const habitRows = await withDbRetry(() =>
        db
          .select()
          .from(habits)
          .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym"))),
      );
      const habit = habitRows[0];
      if (!habit) {
        throw new AppError(404, "HABIT_NOT_FOUND", "Gym habit not found");
      }

      const today = todayInKolkata();
      const currentMonth = today.slice(0, 7);
      const { start: monthStart, end: monthEnd } = monthBounds(month);
      const offWeekdays = habit.offWeekdays as number[];

      // Single indexed query: all completed check-ins from first check-in up to monthEnd
      const rows = await withDbRetry(() =>
        db
          .select({
            checkinDate: checkins.checkinDate,
            checkedAt:   checkins.checkedAt,
          })
          .from(checkins)
          .where(
            and(
              eq(checkins.userId, user.id),
              eq(checkins.habitId, habit.id),
              eq(checkins.valid, true),
              eq(checkins.status, "completed"),
              lte(checkins.checkinDate, monthEnd),
            ),
          )
          .orderBy(asc(checkins.checkinDate)),
      );

      let firstMonth: string;
      if (rows.length > 0) {
        firstMonth = rows[0]!.checkinDate.slice(0, 7);
      } else {
        // Check if user has a later first check-in so MONTH_OUT_OF_RANGE returns the real firstMonth
        const earliestRows = await withDbRetry(() =>
          db
            .select({ checkinDate: checkins.checkinDate })
            .from(checkins)
            .where(
              and(
                eq(checkins.userId, user.id),
                eq(checkins.habitId, habit.id),
                eq(checkins.valid, true),
                eq(checkins.status, "completed"),
              ),
            )
            .orderBy(asc(checkins.checkinDate))
            .limit(1),
        );
        firstMonth = earliestRows[0] ? earliestRows[0].checkinDate.slice(0, 7) : currentMonth;
      }

      if (month < firstMonth || month > currentMonth) {
        res.status(400).json({
          error: "MONTH_OUT_OF_RANGE",
          firstMonth,
          currentMonth,
        });
        return;
      }

      const checkedAtMap = new Map<string, string>();
      const checkinDates: string[] = [];
      for (const r of rows) {
        checkinDates.push(r.checkinDate);
        if (r.checkedAt) {
          checkedAtMap.set(
            r.checkinDate,
            r.checkedAt instanceof Date ? r.checkedAt.toISOString() : String(r.checkedAt),
          );
        }
      }

      const dayStatuses = getDayStatuses(
        checkinDates,
        offWeekdays,
        monthStart,
        monthEnd,
        GRACE_DAYS_PER_MONTH,
        today,
      );

      const days = dayStatuses.map((entry) => {
        if (entry.status === "done") {
          const checkedInAt = checkedAtMap.get(entry.date);
          return checkedInAt
            ? { date: entry.date, status: entry.status, checkedInAt }
            : { date: entry.date, status: entry.status };
        }
        return { date: entry.date, status: entry.status };
      });

      let done = 0;
      let grace = 0;
      let missed = 0;
      let rest = 0;
      let bestRunInMonth = 0;
      let running = 0;

      for (const day of days) {
        if (day.status === "done") {
          done += 1;
          running += 1;
          if (running > bestRunInMonth) bestRunInMonth = running;
        } else if (day.status === "grace") {
          grace += 1;
          running += 1;
          if (running > bestRunInMonth) bestRunInMonth = running;
        } else if (day.status === "rest") {
          rest += 1;
        } else {
          if (day.status === "missed") missed += 1;
          running = 0;
        }
      }

      const todayIsRestDay = offWeekdays.includes(weekdayOfStr(today));
      const todayPending =
        month === currentMonth && !todayIsRestDay && !checkedAtMap.has(today);

      res.set(
        "Cache-Control",
        month < currentMonth ? "private, max-age=60" : "no-store",
      );

      res.json({
        month,
        firstMonth,
        currentMonth,
        ...(todayPending ? { todayPending: true } : {}),
        days,
        stats: {
          done,
          grace,
          missed,
          rest,
          bestRunInMonth,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/habits/gym/stats ────────────────────────────────────────────

router.get(
  "/gym/stats",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;

      const habitRows = await withDbRetry(() =>
        db
          .select()
          .from(habits)
          .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym"))),
      );
      const habit = habitRows[0];
      if (!habit) {
        throw new AppError(404, "HABIT_NOT_FOUND", "Gym habit not found");
      }

      // Single indexed query for all completed check-ins of this habit
      const rows = await withDbRetry(() =>
        db
          .select({
            checkinDate: checkins.checkinDate,
            checkedAt:   checkins.checkedAt,
            completedAt: checkins.completedAt,
            createdAt:   checkins.createdAt,
          })
          .from(checkins)
          .where(
            and(
              eq(checkins.userId, user.id),
              eq(checkins.habitId, habit.id),
              eq(checkins.valid, true),
              eq(checkins.status, "completed"),
            ),
          )
          .orderBy(asc(checkins.checkinDate)),
      );

      const today = todayInKolkata();
      const stats = computeStats({
        checkins: rows.map((r) => {
          const ts = r.completedAt ?? r.createdAt ?? r.checkedAt;
          return {
            date:        r.checkinDate,
            checkedInAt: r.checkedAt instanceof Date ? r.checkedAt.toISOString() : String(r.checkedAt),
            completedAt: ts instanceof Date ? ts.toISOString() : String(ts),
          };
        }),
        offWeekdays:    habit.offWeekdays as number[],
        todayIST:       today,
        graceAllowance: GRACE_DAYS_PER_MONTH,
      });

      res.set("Cache-Control", "private, max-age=60");
      res.json({
        ...stats,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/habits/gym/badges ───────────────────────────────────────────

router.get(
  "/gym/badges",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;

      const habitRows = await withDbRetry(() =>
        db
          .select()
          .from(habits)
          .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym"))),
      );
      const habit = habitRows[0];
      if (!habit) {
        throw new AppError(404, "HABIT_NOT_FOUND", "Gym habit not found");
      }

      const payload = await getBadgesPayload(
        user.id,
        habit.id,
        habit.offWeekdays as number[],
      );
      res.json(payload);
    } catch (err) {
      next(err);
    }
  },
);

// ─── Date helpers (only used in this file) ────────────────────────────────────

function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Suppress unused import warnings — weekdayOf is used indirectly via computeStreak
void weekdayOf;
void todayInKolkata;

export default router;
