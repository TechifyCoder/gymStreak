import { logger } from "../lib/logger";

export interface RetryOptions {
  /** Number of retry attempts after the initial try. Default: 2. */
  retries?: number;
  /** Backoff delays in ms before each retry. Default: [1000, 2000]. */
  delaysMs?: readonly number[];
}

const DEFAULT_RETRIES = 2;
const DEFAULT_DELAYS_MS: readonly number[] = [1_000, 2_000];

const RETRYABLE_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "57P01", // Postgres admin_shutdown
]);

const RETRYABLE_MESSAGE_PATTERNS = [
  "connection terminated",
  "econnreset",
  "etimedout",
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorCode(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Returns true ONLY for transient connection-class errors.
 * Walks `cause` (Drizzle wraps pg errors in DrizzleQueryError) and
 * `AggregateError.errors`. Never matches SQL syntax or constraint errors.
 */
export function isRetryableDbError(err: unknown, visited = new Set<unknown>()): boolean {
  if (typeof err !== "object" || err === null || visited.has(err)) {
    return false;
  }
  visited.add(err);

  const code = getErrorCode(err);
  if (code) {
    if (RETRYABLE_CODES.has(code)) return true;
    // Never retry SQL/data/constraint Postgres errors (e.g. 22xxx, 23xxx, 42xxx)
    if (code.startsWith("22") || code.startsWith("23") || code.startsWith("42")) {
      return false;
    }
  }

  const lowerMsg = getErrorMessage(err).toLowerCase();
  if (RETRYABLE_MESSAGE_PATTERNS.some((pattern) => lowerMsg.includes(pattern))) {
    return true;
  }

  const cause = (err as { cause?: unknown }).cause;
  if (cause !== undefined && isRetryableDbError(cause, visited)) {
    return true;
  }

  const nestedErrors = (err as { errors?: unknown }).errors;
  if (Array.isArray(nestedErrors)) {
    return nestedErrors.some((nested) => isRetryableDbError(nested, visited));
  }

  return false;
}

function findRetryableCode(err: unknown, visited = new Set<unknown>()): string | undefined {
  if (typeof err !== "object" || err === null || visited.has(err)) return undefined;
  visited.add(err);

  const code = getErrorCode(err);
  if (code && RETRYABLE_CODES.has(code)) return code;

  const cause = (err as { cause?: unknown }).cause;
  if (cause !== undefined) return findRetryableCode(cause, visited);

  return undefined;
}

/**
 * Retries a connection acquisition or READ-ONLY query when Postgres/Neon
 * fails with a transient connection-class error (e.g. cold-start wake-up).
 *
 * Defaults to 2 retries with 1s then 2s delay.
 * NEVER wrap write queries (INSERT/UPDATE/DELETE) in this helper.
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const retries = options.retries ?? DEFAULT_RETRIES;
  const delaysMs = options.delaysMs ?? DEFAULT_DELAYS_MS;

  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err) {
      if (attempt >= retries || !isRetryableDbError(err)) {
        throw err;
      }

      const delayMs = delaysMs[attempt] ?? delaysMs[delaysMs.length - 1] ?? 1_000;
      const code = findRetryableCode(err) ?? getErrorCode(err);
      logger.warn(
        {
          attempt: attempt + 1,
          maxRetries: retries,
          delayMs,
          code,
          reason: getErrorMessage(err),
        },
        `Retrying read-only DB operation (${attempt + 1}/${retries}) after ${delayMs}ms`,
      );

      await sleep(delayMs);
      attempt += 1;
    }
  }
}
