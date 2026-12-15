import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { eq } from "drizzle-orm";
import { requireAuth } from "../../middleware/auth";
import { db } from "../../db/client";
import { withDbRetry } from "../../db/retry";
import { habits } from "../../db/schema";

const router = Router();

router.get(
  "/",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // requireAuth guarantees req.user is set
      const user = req.user!;

      const userHabits = await withDbRetry(() =>
        db
          .select()
          .from(habits)
          .where(eq(habits.userId, user.id)),
      );

      res.json({
        user: {
          id:        user.id,
          email:     user.email,
          name:      user.name,
          avatarUrl: user.avatarUrl,
          timezone:  user.timezone,
        },
        habits: userHabits.map((h) => ({
          id:          h.id,
          slug:        h.slug,
          name:        h.name,
          offWeekdays: h.offWeekdays,
          locationLat: h.locationLat,
          locationLng: h.locationLng,
          radiusM:     h.radiusM,
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

export default router;

