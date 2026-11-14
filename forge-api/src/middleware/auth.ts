import type { Request, Response, NextFunction } from "express";
import { verifyJwt } from "../lib/jwt";
import { db } from "../db/client";
import { users } from "../db/schema";
import type { User } from "../db/schema";
import { eq } from "drizzle-orm";

// ─── Extend Express Request with the authenticated user ──────────────────────

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

// ─── Auth middleware ──────────────────────────────────────────────────────────

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers["authorization"];

  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Missing or invalid Authorization header" },
    });
    return;
  }

  const token = header.slice(7);

  try {
    const payload = verifyJwt(token);

    const result = await db.select().from(users).where(eq(users.id, payload.sub));
    const user = result[0];

    if (!user) {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "User not found" },
      });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Invalid or expired token" },
    });
  }
}

