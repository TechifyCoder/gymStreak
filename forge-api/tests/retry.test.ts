import { describe, it, expect, vi, afterEach } from "vitest";
import { withDbRetry, isRetryableDbError } from "../src/db/retry";

function makeError(message: string, code?: string, cause?: unknown): Error & { code?: string; cause?: unknown } {
  const err = new Error(message) as Error & { code?: string; cause?: unknown };
  if (code !== undefined) err.code = code;
  if (cause !== undefined) err.cause = cause;
  return err;
}

describe("isRetryableDbError", () => {
  it("matches connection-class codes and messages", () => {
    expect(isRetryableDbError(makeError("socket hang up", "ECONNRESET"))).toBe(true);
    expect(isRetryableDbError(makeError("connect timed out", "ETIMEDOUT"))).toBe(true);
    expect(isRetryableDbError(makeError("terminating connection", "57P01"))).toBe(true);
    expect(isRetryableDbError(makeError("Connection terminated due to connection timeout"))).toBe(true);
    expect(isRetryableDbError(makeError("Connection terminated unexpectedly"))).toBe(true);
  });

  it("matches Drizzle-wrapped errors via cause", () => {
    const inner = makeError("Connection terminated due to connection timeout");
    const wrapped = makeError("Failed query: select ...", undefined, inner);
    expect(isRetryableDbError(wrapped)).toBe(true);

    const innerCode = makeError("reset", "ECONNRESET");
    const wrappedCode = makeError("Failed query: select ...", undefined, innerCode);
    expect(isRetryableDbError(wrappedCode)).toBe(true);
  });

  it("rejects SQL errors, constraint violations, and unrelated errors", () => {
    expect(isRetryableDbError(makeError('relation "users" does not exist', "42P01"))).toBe(false);
    expect(isRetryableDbError(makeError("syntax error at or near SELECT", "42601"))).toBe(false);
    expect(isRetryableDbError(makeError("duplicate key value violates unique constraint", "23505"))).toBe(false);
    expect(isRetryableDbError(makeError("invalid input syntax for type uuid", "22P02"))).toBe(false);
    expect(isRetryableDbError(new Error("something else"))).toBe(false);
    expect(isRetryableDbError(null)).toBe(false);
  });
});

describe("withDbRetry", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries on ECONNRESET with 1s then 2s backoff and returns result", async () => {
    vi.useFakeTimers();

    const op = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(makeError("read ECONNRESET", "ECONNRESET"))
      .mockRejectedValueOnce(makeError("Connection terminated due to connection timeout"))
      .mockResolvedValueOnce("ok");

    const promise = withDbRetry(op);

    // First attempt failed immediately; waiting 1s before retry #1
    await vi.advanceTimersByTimeAsync(999);
    expect(op).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(op).toHaveBeenCalledTimes(2);

    // Second attempt failed; waiting 2s before retry #2
    await vi.advanceTimersByTimeAsync(1_999);
    expect(op).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(op).toHaveBeenCalledTimes(3);

    await expect(promise).resolves.toBe("ok");
  });

  it("retries on 57P01 and ETIMEDOUT", async () => {
    vi.useFakeTimers();

    const op = vi
      .fn<() => Promise<number>>()
      .mockRejectedValueOnce(makeError("admin shutdown", "57P01"))
      .mockRejectedValueOnce(makeError("connect ETIMEDOUT", "ETIMEDOUT"))
      .mockResolvedValueOnce(42);

    const promise = withDbRetry(op);
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toBe(42);
    expect(op).toHaveBeenCalledTimes(3);
  });

  it("rethrows the error after exhausting 2 retries (3 attempts total)", async () => {
    vi.useFakeTimers();

    const err = makeError("Connection terminated due to connection timeout");
    const op = vi.fn<() => Promise<never>>().mockRejectedValue(err);

    const promise = withDbRetry(op);
    // Attach rejection handler before advancing timers so Node doesn't warn about unhandled rejection
    const assertion = expect(promise).rejects.toBe(err);
    await vi.runAllTimersAsync();

    await assertion;
    expect(op).toHaveBeenCalledTimes(3);
  });

  it("does NOT retry on SQL errors (42P01, 42601)", async () => {
    const sqlErr = makeError('relation "habits" does not exist', "42P01");
    const op = vi.fn<() => Promise<never>>().mockRejectedValue(sqlErr);

    await expect(withDbRetry(op)).rejects.toBe(sqlErr);
    expect(op).toHaveBeenCalledTimes(1);
  });

  it("does NOT retry on unique constraint violations (23505)", async () => {
    const uniqueErr = makeError("duplicate key value violates unique constraint", "23505");
    const op = vi.fn<() => Promise<never>>().mockRejectedValue(uniqueErr);

    await expect(withDbRetry(op)).rejects.toBe(uniqueErr);
    expect(op).toHaveBeenCalledTimes(1);
  });

  it("retries when a Drizzle-wrapped error wraps a connection error in cause", async () => {
    vi.useFakeTimers();

    const wrapped = makeError(
      "Failed query: select * from habits",
      undefined,
      makeError("Connection terminated unexpectedly"),
    );
    const op = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(wrapped)
      .mockResolvedValueOnce("recovered");

    const promise = withDbRetry(op);
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toBe("recovered");
    expect(op).toHaveBeenCalledTimes(2);
  });
});
