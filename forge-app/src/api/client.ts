import { getToken } from "../auth/storage";

const BASE = process.env["EXPO_PUBLIC_API_URL"] ?? "";
const TIMEOUT_MS = 45_000;
const WARMUP_TIMEOUT_MS = 70_000;
const GET_RETRY_DELAYS_MS: readonly number[] = [2_000, 5_000];

// ─── Error type ───────────────────────────────────────────────────────────────

export interface ApiErrorExtras {
  distanceMeters?:   number;
  distanceM?:        number;
  radiusM?:          number;
  remainingSeconds?: number;
}

export class ApiError extends Error {
  public readonly distanceMeters?: number;
  public readonly distanceM?: number;
  public readonly radiusM?: number;
  public readonly remainingSeconds?: number;

  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    extras?: ApiErrorExtras,
  ) {
    super(message);
    this.name = "ApiError";
    this.distanceMeters = extras?.distanceMeters;
    this.distanceM = extras?.distanceM;
    this.radiusM = extras?.radiusM;
    this.remainingSeconds = extras?.remainingSeconds;
  }
}

// ─── Global unauthorized handler (set by AuthContext) ─────────────────────────

let _onUnauthorized: (() => void) | undefined;
export function setUnauthorizedHandler(fn: () => void): void {
  _onUnauthorized = fn;
}

let _onLiveSuccess: (() => void) | undefined;
export function setOnLiveSuccessHandler(fn: () => void): void {
  _onLiveSuccess = fn;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableTransportError(err: ApiError): boolean {
  return err.status === 0 && (err.code === "NETWORK_ERROR" || err.code === "TIMEOUT");
}

// ─── Fire-and-forget server warm-up ───────────────────────────────────────────
// Wakes both Render free tier and Neon Postgres on app launch.
// Never sends auth tokens, ignores all results, and never shows errors.

export function warmUpServer(): void {
  if (!BASE) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WARMUP_TIMEOUT_MS);
  const url = `${BASE}/health/db`;
  console.warn(`[api] warm-up → GET ${url}`);

  void fetch(url, { method: "GET", signal: controller.signal })
    .then((res) => {
      console.warn(`[api] warm-up ← ${res.status} GET ${url}`);
    })
    .catch((err: unknown) => {
      console.warn("[api] warm-up ignored:", String(err));
    })
    .finally(() => {
      clearTimeout(timer);
    });
}

// ─── Core fetch wrapper ───────────────────────────────────────────────────────

async function executeRequest<T>(path: string, init: RequestInit): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const token = await getToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  const url = `${BASE}${path}`;
  console.warn(`[api] → ${method} ${url}`);

  try {
    const res = await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    });

    clearTimeout(timer);

    console.warn(`[api] ← ${res.status} ${method} ${url}`);

    if (res.status === 401) {
      _onUnauthorized?.();
      throw new ApiError("UNAUTHORIZED", "Session expired. Please sign in again.", 401);
    }

    let json: unknown;
    try {
      json = (await res.json()) as unknown;
    } catch {
      if (!res.ok) {
        console.warn(`[api] non-JSON error body (${res.status}) for ${method} ${url}`);
        throw new ApiError(
          res.status >= 500 ? "SERVER_ERROR" : "HTTP_ERROR",
          res.status >= 500 ? "Server error. Please try again." : "Something went wrong",
          res.status,
        );
      }
      throw new ApiError("INVALID_RESPONSE", "Invalid server response.", res.status);
    }

    if (!res.ok) {
      const err = json as {
        error?: {
          code?: string;
          message?: string;
          distanceMeters?: number;
          distanceM?: number;
          radiusM?: number;
          remainingSeconds?: number;
        };
      };
      console.warn("[api] error body:", JSON.stringify(err));
      throw new ApiError(
        err.error?.code    ?? "UNKNOWN",
        err.error?.message ?? "Something went wrong",
        res.status,
        {
          distanceMeters:   err.error?.distanceMeters,
          distanceM:        err.error?.distanceM,
          radiusM:          err.error?.radiusM,
          remainingSeconds: err.error?.remainingSeconds,
        },
      );
    }

    if (path !== "/api/v1/habits/gym/checkin/offline" && path !== "/health/db") {
      try { _onLiveSuccess?.(); } catch { }
    }

    return json as T;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof ApiError) throw err;
    if ((err as Error).name === "AbortError") {
      console.warn("[api] request timed out:", url);
      throw new ApiError("TIMEOUT", "Request timed out. The server may be starting up.", 0);
    }
    console.warn("[api] network error:", String(err));
    throw new ApiError("NETWORK_ERROR", "No internet connection.", 0);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const maxRetries = method === "GET" ? GET_RETRY_DELAYS_MS.length : 0;

  let attempt = 0;
  while (true) {
    try {
      return await executeRequest<T>(path, init);
    } catch (err) {
      if (
        !(err instanceof ApiError) ||
        attempt >= maxRetries ||
        !isRetryableTransportError(err)
      ) {
        throw err;
      }

      const delayMs = GET_RETRY_DELAYS_MS[attempt] ?? 5_000;
      console.warn(
        `[api] retry ${attempt + 1}/${maxRetries} for ${method} ${BASE}${path} in ${delayMs}ms (reason: ${err.code})`,
      );
      await sleep(delayMs);
      attempt += 1;
    }
  }
}

// ─── Typed client ─────────────────────────────────────────────────────────────

export const api = {
  get:  <T>(path: string)                => request<T>(path, { method: "GET" }),
  post: <T>(path: string, body: unknown) => request<T>(path, { method: "POST",  body: JSON.stringify(body) }),
  put:  <T>(path: string, body: unknown) => request<T>(path, { method: "PUT",   body: JSON.stringify(body) }),
  patch:<T>(path: string, body: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
};
