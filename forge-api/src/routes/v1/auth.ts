import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { verifyGoogleToken, upsertUser } from "../../services/auth.service";
import { signJwt } from "../../lib/jwt";
import { AppError } from "../../middleware/errorHandler";

const router = Router();

const googleAuthSchema = z.object({
  idToken: z.string().min(1, "idToken is required"),
});

router.post(
  "/google",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = googleAuthSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "idToken is required");
      }

      // verifyGoogleToken wraps ALL library errors as AppError(401, "INVALID_TOKEN").
      // If it throws something else it's a genuine unexpected error → let it 500.
      const profile = await verifyGoogleToken(parsed.data.idToken);

      // DB errors from upsertUser should NOT become 401 — they propagate as 500.
      const user  = await upsertUser(profile);
      const token = signJwt({ sub: user.id });

      res.json({
        token,
        user: {
          id:        user.id,
          email:     user.email,
          name:      user.name,
          avatarUrl: user.avatarUrl,
        },
      });
    } catch (err) {
      // AppError (including INVALID_TOKEN from verifyGoogleToken) passes through as-is.
      // Everything else reaches the global error handler which logs it and returns 500.
      next(err);
    }
  },
);

export default router;

