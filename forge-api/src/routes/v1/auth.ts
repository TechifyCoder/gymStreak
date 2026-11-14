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

      const profile = await verifyGoogleToken(parsed.data.idToken);
      const user    = await upsertUser(profile);
      const token   = signJwt({ sub: user.id });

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
      // If it's already an AppError, pass through; otherwise wrap as 401
      if (err instanceof AppError) {
        next(err);
        return;
      }
      next(new AppError(401, "AUTH_FAILED", "Google authentication failed"));
    }
  },
);

export default router;

