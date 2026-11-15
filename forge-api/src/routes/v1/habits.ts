import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db/client";
import { habits } from "../../db/schema";
import { requireAuth } from "../../middleware/auth";
import { AppError } from "../../middleware/errorHandler";

const router = Router();

// All routes require auth
router.use(requireAuth);

// ─── GET /api/v1/habits/gym ───────────────────────────────────────────────────

router.get(
  "/gym",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const rows = await db
        .select()
        .from(habits)
        .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym")));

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

export default router;
