import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { eq, and, gte, lte } from "drizzle-orm";
import { db } from "../../db/client";
import { withDbRetry } from "../../db/retry";
import { habits, checkins } from "../../db/schema";
import { requireAuth } from "../../middleware/auth";
import { AppError } from "../../middleware/errorHandler";
import { todayInKolkata, weekdayOf } from "../../lib/date";
import { haversineMetres } from "../../lib/haversine";
import { computeStreak } from "../../lib/streak";
import { logger } from "../../lib/logger";
import { awardBadges } from "../../services/badges.service";

const router = Router();
router.use(requireAuth);

// ─── POST /api/v1/checkins ───────────────────────────────────────────────────

const checkinBodySchema = z.object({
  lat:       z.number().min(-90).max(90),
  lng:       z.number().min(-180).max(180),
  accuracyM: z.number().min(0),
});

router.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;

      // Validate body
      const parsed = checkinBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.errors[0]?.message ?? "Invalid check-in data",
        );
      }
      const { lat, lng, accuracyM } = parsed.data;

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

      // Rule a: gym location not set
      if (habit.locationLat === null || habit.locationLng === null) {
        throw new AppError(
          409,
          "GYM_LOCATION_NOT_SET",
          "Your gym location is not set. Stand inside your gym and save your location first.",
        );
      }

      // Rule b: rest day
      const today = todayInKolkata();
      // Build a date in IST by parsing the YYYY-MM-DD string
      const todayParts = today.split("-").map(Number);
      // Create date at noon IST to safely get the weekday
      const todayDate = new Date(
        Date.UTC(
          todayParts[0]!,
          todayParts[1]! - 1,
          todayParts[2]!,
          6, 30, 0, // 06:30 UTC = 12:00 IST
        ),
      );
      const wd = weekdayOf(todayDate);
      if ((habit.offWeekdays as number[]).includes(wd)) {
        throw new AppError(
          409,
          "REST_DAY",
          "Today is a rest day. No check-in needed — enjoy the break!",
        );
      }

      // Rule d: GPS accuracy too low (checked before distance, before DB write)
      if (accuracyM > 100) {
        throw new AppError(
          422,
          "LOW_GPS_ACCURACY",
          `GPS accuracy is ${Math.round(accuracyM)}m — too low. Move to an open area, wait a few seconds, and try again.`,
        );
      }

      // Rule e: distance from gym
      const distanceM = haversineMetres(
        lat, lng,
        habit.locationLat, habit.locationLng,
      );

      if (distanceM > habit.radiusM) {
        res.status(422).json({
          error: {
            code:      "TOO_FAR_FROM_GYM",
            message:   `You are ${Math.round(distanceM)}m from the gym (allowed: ${habit.radiusM}m). Move closer and try again.`,
            distanceM: Math.round(distanceM),
            radiusM:   habit.radiusM,
          },
        });
        return;
      }

      // Rule c: duplicate — unique constraint (23505) handles DB-level race
      try {
        const inserted = await db
          .insert(checkins)
          .values({
            userId:      user.id,
            habitId:     habit.id,
            checkinDate: today,
            lat,
            lng,
            accuracyM,
            distanceM:   Math.round(distanceM),
            valid:       true,
          })
          .returning();

        const checkin = inserted[0];
        if (!checkin) {
          throw new AppError(500, "DB_ERROR", "Failed to save check-in");
        }

        // Compute streak including today's new check-in for milestone detection
        const allRows = await withDbRetry(() =>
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
        const allDates = allRows.map((r) => r.checkinDate);
        const streak = computeStreak(allDates, today, habit.offWeekdays as number[]);

        // Award milestone badges inside an isolated try/catch so a badge error
        // can NEVER make a saved check-in fail.
        let newBadges: number[] = [];
        try {
          newBadges = await awardBadges(user.id, habit.id, streak);
        } catch (badgeErr) {
          logger.error(
            {
              type:    "BADGE_AWARD_ERROR",
              userId:  user.id,
              habitId: habit.id,
              err:     badgeErr instanceof Error ? badgeErr.message : String(badgeErr),
              stack:   badgeErr instanceof Error ? badgeErr.stack : undefined,
            },
            "Failed to award badges after check-in (continuing)",
          );
        }

        res.status(201).json({
          checkin: {
            id:          checkin.id,
            checkinDate: checkin.checkinDate,
            distanceM:   checkin.distanceM,
            accuracyM:   checkin.accuracyM,
            valid:       checkin.valid,
          },
          distanceM:            Math.round(distanceM),
          currentStreak:        streak.currentStreak,
          justReachedMilestone: streak.justReachedMilestone,
          newBadges,
        });
      } catch (dbErr) {
        // Postgres unique-violation
        const pgErr = dbErr as Error & { code?: string };
        if (pgErr.code === "23505") {
          throw new AppError(
            409,
            "ALREADY_CHECKED_IN",
            "You have already checked in for today. See you tomorrow!",
          );
        }
        logger.error({ err: String(dbErr) }, "Unexpected DB error inserting check-in");
        throw dbErr;
      }
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/checkins?from=YYYY-MM-DD&to=YYYY-MM-DD ─────────────────────

router.get(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;

      const from = String(req.query["from"] ?? "");
      const to   = String(req.query["to"]   ?? "");

      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (!datePattern.test(from) || !datePattern.test(to)) {
        throw new AppError(400, "VALIDATION_ERROR", "from and to must be YYYY-MM-DD");
      }
      if (from > to) {
        throw new AppError(400, "VALIDATION_ERROR", "from must be <= to");
      }

      // Guard: max 400 days range
      const msInDay = 86_400_000;
      const days = (new Date(to).getTime() - new Date(from).getTime()) / msInDay;
      if (days > 400) {
        throw new AppError(400, "VALIDATION_ERROR", "Date range must be 400 days or less");
      }

      // Find gym habit id
      const habitRows = await withDbRetry(() =>
        db
          .select({ id: habits.id })
          .from(habits)
          .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym"))),
      );
      const habit = habitRows[0];
      if (!habit) {
        res.json({ checkins: [] });
        return;
      }

      const rows = await withDbRetry(() =>
        db
          .select()
          .from(checkins)
          .where(
            and(
              eq(checkins.userId,  user.id),
              eq(checkins.habitId, habit.id),
              gte(checkins.checkinDate, from),
              lte(checkins.checkinDate, to),
            ),
          ),
      );

      res.json({
        checkins: rows.map((c) => ({
          id:          c.id,
          checkinDate: c.checkinDate,
          distanceM:   c.distanceM,
          accuracyM:   c.accuracyM,
          valid:       c.valid,
          checkedAt:   c.checkedAt,
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
