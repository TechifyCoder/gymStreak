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
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }
}

// ─── Consistent error response shape ─────────────────────────────────────────

export interface ErrorBody {
  error: { code: string; message: string };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns true when the error message looks like a Postgres / Drizzle error. */
function isDbError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  // pg driver error codes live on a `code` property; also check message patterns
  const pgErr = err as Error & { code?: string };
  if (pgErr.code?.startsWith("23") || pgErr.code?.startsWith("42")) return true; // constraint / relation errors
  return (
    err.message.includes("relation") ||     // "relation 'users' does not exist"
    err.message.includes("does not exist") ||
    err.message.includes("connection") ||
    err.message.includes("ECONNREFUSED")
  );
}

/** Strips anything that looks like a JWT or idToken from an error message. */
function sanitiseMessage(msg: string): string {
  // Remove Bearer tokens and long base64url strings (JWTs / Google tokens)
  return msg.replace(/Bearer\s+[\w.-]+/gi, "Bearer [REDACTED]")
            .replace(/eyJ[\w.-]{20,}/g, "[REDACTED_TOKEN]");
}

// ─── Global error handler middleware ─────────────────────────────────────────
// MUST have 4 parameters so Express recognises it as an error handler.

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  // ── 1. Known operational errors (AppError) ───────────────────────────────────
  if (err instanceof AppError) {
    // Log 5xx AppErrors as errors, 4xx as debug (expected user mistakes)
    if (err.statusCode >= 500) {
      logger.error(
        { code: err.code, status: err.statusCode, stack: err.stack },
        `AppError: ${err.message}`,
      );
    } else {
      logger.debug(
        { code: err.code, status: err.statusCode },
        `AppError: ${err.message}`,
      );
    }

    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message },
    } satisfies ErrorBody);
    return;
  }

  // ── 2. Unexpected errors — log everything needed for debugging ───────────────
  const isDb  = isDbError(err);
  const stack = err instanceof Error ? err.stack ?? "" : "";
  const rawMsg = err instanceof Error ? err.message : String(err);
  const safeMsg = sanitiseMessage(rawMsg);

  if (isDb) {
    // DB/migration errors get a prominent log line so they're easy to spot
    logger.error(
      {
        type:   "DB_ERROR",
        method:  req.method,
        path:    req.path,
        message: safeMsg,
        stack,
      },
      `DB error on ${req.method} ${req.path}: ${safeMsg}`,
    );
  } else {
    logger.error(
      {
        type:   "UNHANDLED",
        method:  req.method,
        path:    req.path,
        message: safeMsg,
        stack,
      },
      `Unhandled error on ${req.method} ${req.path}: ${safeMsg}`,
    );
  }

  // Never expose internals in production
  const clientMessage =
    env.NODE_ENV === "production"
      ? "Internal server error"
      : safeMsg;

  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: clientMessage },
  } satisfies ErrorBody);
}

