import { getToken } from "../auth/storage";

const BASE = process.env["EXPO_PUBLIC_API_URL"] ?? "";
const TIMEOUT_MS = 30_000;

// ─── Error type ───────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ─── Global unauthorized handler (set by AuthContext) ─────────────────────────

let _onUnauthorized: (() => void) | undefined;
export function setUnauthorizedHandler(fn: () => void): void {
  _onUnauthorized = fn;
}

// ─── Core fetch wrapper ───────────────────────────────────────────────────────

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (res.status === 401) {
      _onUnauthorized?.();
      throw new ApiError("UNAUTHORIZED", "Session expired. Please sign in again.", 401);
    }

    const json = (await res.json()) as unknown;

    if (!res.ok) {
      const err = json as { error?: { code?: string; message?: string } };
      throw new ApiError(
        err.error?.code    ?? "UNKNOWN",
        err.error?.message ?? "Something went wrong",
        res.status,
      );
    }

    return json as T;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof ApiError) throw err;
    if ((err as Error).name === "AbortError") {
      throw new ApiError("TIMEOUT", "Request timed out. The server may be starting up.", 0);
    }
    throw new ApiError("NETWORK_ERROR", "No internet connection.", 0);
  }
}

// ─── Typed client ─────────────────────────────────────────────────────────────

export const api = {
  get:  <T>(path: string)                       => request<T>(path, { method: "GET" }),
  post: <T>(path: string, body: unknown)        => request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  patch:<T>(path: string, body: unknown)        => request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
};

