/**
 * Integration tests for Forge API.
 *
 * Strategy:
 *  - vi.hoisted() builds shared mock state that must be referenced inside vi.mock() factories.
 *  - The DB client is mocked so no real Postgres connection is needed.
 *  - Google auth is mocked so no real token is needed.
 *  - The Express app is imported after all mocks are in place.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";
import request from "supertest";

// ─── Shared mock state (hoisted so vi.mock() factories can close over them) ───

const mocks = vi.hoisted(() => {
  const MOCK_USER = {
    id:        "11111111-1111-1111-1111-111111111111",
    googleSub: "google-sub-123",
    email:     "satish@example.com",
    name:      "Satish Patel",
    avatarUrl: "https://example.com/avatar.jpg",
    timezone:  "Asia/Kolkata",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  const MOCK_HABIT = {
    id:          "22222222-2222-2222-2222-222222222222",
    userId:      "11111111-1111-1111-1111-111111111111",
    slug:        "gym",
    name:        "Gym",
    offWeekdays: [0],
    locationLat: null,
    locationLng: null,
    radiusM:     150,
    createdAt:   new Date("2026-01-01T00:00:00.000Z"),
  };

  // Shared vi.fn() references so tests can use mockResolvedValueOnce etc.
  const mockWhere          = vi.fn();
  const mockInsertReturning = vi.fn();
  const mockVerifyIdToken  = vi.fn();
  const mockGetPayload     = vi.fn();
  const mockPoolQuery      = vi.fn();

  return {
    MOCK_USER,
    MOCK_HABIT,
    mockWhere,
    mockInsertReturning,
    mockVerifyIdToken,
    mockGetPayload,
    mockPoolQuery,
  };
});

// ─── Mock: DB client ──────────────────────────────────────────────────────────

vi.mock("../src/db/client", () => {
  /**
   * Drizzle's insert().values() result is thenable AND chainable.
   * We replicate that dual interface so both patterns work:
   *   await db.insert(habits).values({...})                       ← thenable
   *   await db.insert(users).values({...}).onConflictDoUpdate().returning()  ← chain
   */
  const makeValuesMock = () => {
    const baseResolved = Promise.resolve([] as unknown[]);
    return {
      onConflictDoUpdate: vi.fn(() => ({
        returning: mocks.mockInsertReturning,
      })),
      // Thenable for direct `await`
      then:    baseResolved.then.bind(baseResolved),
      catch:   baseResolved.catch.bind(baseResolved),
      finally: baseResolved.finally.bind(baseResolved),
    };
  };

  return {
    pool: {
      query: mocks.mockPoolQuery,
      on:    vi.fn(),
      end:   vi.fn().mockResolvedValue(undefined),
    },
    db: {
      insert: vi.fn(() => ({ values: vi.fn(() => makeValuesMock()) })),
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where: mocks.mockWhere })),
      })),
    },
    closeDb: vi.fn().mockResolvedValue(undefined),
  };
});

// ─── Mock: google-auth-library ────────────────────────────────────────────────

vi.mock("google-auth-library", () => ({
  OAuth2Client: vi.fn().mockImplementation(() => ({
    verifyIdToken: mocks.mockVerifyIdToken,
  })),
}));

// ─── Import app and helpers AFTER mocks ──────────────────────────────────────

import app from "../src/app";
import { signJwt } from "../src/lib/jwt";

// ─── Default mock implementations (reset per test in beforeEach) ──────────────

function setupDefaultGoogleMock() {
  mocks.mockGetPayload.mockReturnValue({
    sub:            mocks.MOCK_USER.googleSub,
    email:          mocks.MOCK_USER.email,
    email_verified: true,
    name:           mocks.MOCK_USER.name,
    picture:        mocks.MOCK_USER.avatarUrl,
  });
  mocks.mockVerifyIdToken.mockResolvedValue({
    getPayload: mocks.mockGetPayload,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe("GET /health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns ok:true with a timestamp without querying the DB", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.time).toBe("string");
    expect(mocks.mockPoolQuery).not.toHaveBeenCalled();
  });
});

describe("GET /health/db", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("runs select 1 and returns ok:true with dbMs", async () => {
    mocks.mockPoolQuery.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });

    const res = await request(app).get("/health/db");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.dbMs).toBe("number");
    expect(res.body.dbMs).toBeGreaterThanOrEqual(0);
    expect(mocks.mockPoolQuery).toHaveBeenCalledWith("select 1");
  });

  it("returns 500 when DB query fails with a non-retryable error", async () => {
    mocks.mockPoolQuery.mockRejectedValueOnce(new Error("permission denied"));

    const res = await request(app).get("/health/db");
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(mocks.mockPoolQuery).toHaveBeenCalledTimes(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("POST /api/v1/auth/google", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultGoogleMock();
    // Default: insert returns [MOCK_USER], select (habits check) returns []
    mocks.mockInsertReturning.mockResolvedValue([mocks.MOCK_USER]);
    mocks.mockWhere.mockResolvedValue([]); // no existing habits → new user
  });

  it("valid token: creates user + gym habit, returns JWT and user", async () => {
    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({ idToken: "valid-google-id-token" });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
    expect(res.body.user.email).toBe(mocks.MOCK_USER.email);
    expect(res.body.user.id).toBe(mocks.MOCK_USER.id);
    expect(res.body.user).not.toHaveProperty("googleSub"); // never leak internal fields
  });

  it("repeat login (existing user): does NOT fail or duplicate, returns JWT", async () => {
    // Simulate existing habits → upsertUser won't create a new habit
    mocks.mockWhere.mockResolvedValue([mocks.MOCK_HABIT]);

    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({ idToken: "valid-google-id-token" });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
  });

  it("bad Google token: returns 401 INVALID_TOKEN", async () => {
    mocks.mockVerifyIdToken.mockRejectedValueOnce(new Error("Token is invalid or expired"));

    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({ idToken: "garbage-token" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_TOKEN");
  });

  it("unverified email: returns 401 INVALID_TOKEN", async () => {
    mocks.mockGetPayload.mockReturnValueOnce({
      sub:            "google-sub-123",
      email:          "satish@example.com",
      email_verified: false,
      name:           "Satish Patel",
      picture:        null,
    });

    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({ idToken: "unverified-email-token" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_TOKEN");
  });

  it("missing idToken: returns 400 VALIDATION_ERROR", async () => {
    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("GET /api/v1/me", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("no token: returns 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/api/v1/me");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("invalid/tampered token: returns 401", async () => {
    const res = await request(app)
      .get("/api/v1/me")
      .set("Authorization", "Bearer this.is.garbage");

    expect(res.status).toBe(401);
  });

  it("valid token: returns user + habits array", async () => {
    // requireAuth will call db.select().from(users).where() → needs to find the user
    // /me route will call db.select().from(habits).where() → returns habit list
    mocks.mockWhere
      .mockResolvedValueOnce([mocks.MOCK_USER])   // 1st call: user lookup in requireAuth
      .mockResolvedValueOnce([mocks.MOCK_HABIT]); // 2nd call: habits in /me handler

    const token = signJwt({ sub: mocks.MOCK_USER.id });

    const res = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(mocks.MOCK_USER.email);
    expect(res.body.user.timezone).toBe("Asia/Kolkata");
    expect(Array.isArray(res.body.habits)).toBe(true);
    expect(res.body.habits[0].slug).toBe("gym");
  });

  it("valid token but user deleted from DB: returns 401", async () => {
    mocks.mockWhere.mockResolvedValueOnce([]); // user not found

    const token = signJwt({ sub: mocks.MOCK_USER.id });

    const res = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("valid token when DB lookup fails: returns 500 instead of 401", async () => {
    mocks.mockWhere.mockRejectedValueOnce(new Error('relation "users" does not exist'));

    const token = signJwt({ sub: mocks.MOCK_USER.id });

    const res = await request(app)
      .get("/api/v1/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

