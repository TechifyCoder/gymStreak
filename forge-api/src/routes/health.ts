import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { pool } from "../db/client";
import { withDbRetry } from "../db/retry";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

router.get(
  "/health/db",
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const start = Date.now();
      await withDbRetry(() => pool.query("select 1"));
      const dbMs = Date.now() - start;
      res.json({ ok: true, dbMs });
    } catch (err) {
      next(err);
    }
  },
);

export default router;

