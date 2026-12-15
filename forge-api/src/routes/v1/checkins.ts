import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { eq, and, gte, lte } from "drizzle-orm";
import { db } from "../../db/client";
import { withDbRetry } from "../../db/retry";
import { habits, checkins } from "../../db/schema";
import { requireAuth } from "../../middleware/auth";
import { AppError } from "../../middleware/errorHandler";
import {
  locationPayloadSchema,
  startCheckin,
} from "../../services/checkin.service";

const router = Router();
router.use(requireAuth);

// ─── POST /api/v1/checkins (START step) ──────────────────────────────────────
// Preserves the existing endpoint path and accepts both legacy { lat, lng, accuracyM }
// and anti-cheat { latitude, longitude, accuracy, timestamp, mocked } payloads.

router.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const parsed = locationPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.errors[0]?.message ?? "Invalid check-in data",
        );
      }

      const result = await startCheckin(user.id, parsed.data);
      res.status(result.statusCode).json(result.body);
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
              eq(checkins.status,  "completed"),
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
