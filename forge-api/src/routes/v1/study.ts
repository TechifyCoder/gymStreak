import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { AppError } from "../../middleware/errorHandler";
import { requireAuth } from "../../middleware/auth";
import {
  createStudySession,
  createStudySessionSchema,
  getStudyHistory,
  getStudySummary,
  listStudySessions,
  setStudyGoal,
} from "../../services/study.service";

const router = Router();
router.use(requireAuth);

// ─── PUT /api/v1/study/goal ──────────────────────────────────────────────────

router.put(
  "/goal",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const body = (req.body ?? {}) as { minutes?: unknown };
      const result = await setStudyGoal(user.id, body.minutes);
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      next(err);
    }
  },
);

// ─── POST /api/v1/study/sessions ─────────────────────────────────────────────

router.post(
  "/sessions",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const parsed = createStudySessionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.errors[0]?.message ?? "Invalid study session data",
        );
      }

      const result = await createStudySession(user.id, parsed.data);
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/study/summary ───────────────────────────────────────────────

router.get(
  "/summary",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const summary = await getStudySummary(user.id);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/study/history?month=YYYY-MM ─────────────────────────────────

router.get(
  "/history",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const monthParam = req.query["month"];
      const month = typeof monthParam === "string" ? monthParam : "";
      const result = await getStudyHistory(user.id, month);
      if (result.statusCode === 200) {
        res.set("Cache-Control", result.cacheControl);
      }
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      next(err);
    }
  },
);

// ─── GET /api/v1/study/sessions?limit=30 ─────────────────────────────────────

router.get(
  "/sessions",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const rawLimit = req.query["limit"];
      const parsedLimit = rawLimit !== undefined ? Number(rawLimit) : 30;
      const result = await listStudySessions(user.id, parsedLimit);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
