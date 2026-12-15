import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db/client";
import { withDbRetry } from "../../db/retry";
import { habits, checkins } from "../../db/schema";
import { requireAuth } from "../../middleware/auth";
import { AppError } from "../../middleware/errorHandler";
import { todayInKolkata, weekdayOf } from "../../lib/date";
import { computeStreak } from "../../lib/streak";
import { getBadgesPayload } from "../../services/badges.service";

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

      // Load all checkin dates
      const allCheckins = await withDbRetry(() =>
        db
          .select({ checkinDate: checkins.checkinDate })
          .from(checkins)
          .where(
            and(
              eq(checkins.userId, user.id),
              eq(checkins.habitId, habit.id),
              eq(checkins.valid, true),
            ),
          ),
      );
      const checkinDates = allCheckins.map((c) => c.checkinDate);

      // Compute streak
      const today = todayInKolkata();
      const offWeekdays = habit.offWeekdays as number[];
      const streak = computeStreak(checkinDates, today, offWeekdays);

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
        hasLocation:             habit.locationLat !== null && habit.locationLng !== null,
        week,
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
