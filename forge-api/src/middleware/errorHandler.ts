import type { Request, Response, NextFunction } from "express";
import { env } from "../config/env";
import { logger } from "../lib/logger";

// ─── Typed application error ──────────────────────────────────────────────────

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
    // Maintain proper stack trace in V8
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }
}

// ─── Consistent error response shape ─────────────────────────────────────────

export interface ErrorBody {
  error: { code: string; message: string };
}

// ─── Global error handler middleware ─────────────────────────────────────────
// MUST have 4 parameters so Express recognises it as an error handler.

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message },
    } satisfies ErrorBody);
    return;
  }

  // Unexpected error — log full details server-side, return generic message
  logger.error({ err }, "Unhandled error");

  const message =
    env.NODE_ENV === "production"
      ? "Internal server error"
      : err instanceof Error
        ? err.message
        : "Unknown error";

  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message },
  } satisfies ErrorBody);
}

