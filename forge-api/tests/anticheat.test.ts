import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

// ─── Shared in-memory DB state ───────────────────────────────────────────────

interface MockCheckinRow {
  id:             string;
  userId:         string;
  habitId:        string;
  checkinDate:    string;
  checkedAt:      Date;
  lat:            number | null;
  lng:            number | null;
  accuracyM:      number | null;
  distanceM:      number | null;
  valid:          boolean;
  status:         "started" | "completed";
  startedAt:      Date | null;
  completedAt:    Date | null;
  startDistanceM: number | null;
  endDistanceM:   number | null;
  startAccuracyM: number | null;
  endAccuracyM:   number | null;
  flags:          Record<string, number>;
  createdAt:      Date;
}

const state = vi.hoisted(() => {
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
    locationLat: 22.7196,
    locationLng: 75.8577,
    radiusM:     150,
    createdAt:   new Date("2026-01-01T00:00:00.000Z"),
  };

  let checkinRows: MockCheckinRow[] = [];
  let badgeRows: Array<{ userId: string; habitId: string; milestone: number; earnedDate: string }> = [];
  let nextId = 1;

  return {
    MOCK_USER,
    MOCK_HABIT,
    getCheckinRows: () => checkinRows,
    setCheckinRows: (rows: MockCheckinRow[]) => { checkinRows = [...rows]; },
    allocId: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
    resetIds: () => { nextId = 1; },
    getBadgeRows: () => badgeRows,
    setBadgeRows: (rows: typeof badgeRows) => { badgeRows = [...rows]; },
  };
});

// ─── Drizzle-aware in-memory DB mock ─────────────────────────────────────────

vi.mock("../src/db/client", async () => {
  const { badges, checkins, habits, users } = await import("../src/db/schema");
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();

  function filterCheckins(cond: unknown): MockCheckinRow[] {
    let rows = [...state.getCheckinRows()];
    if (!cond) return rows;
    const { sql, params } = dialect.sqlToQuery(cond as never);

    for (const m of sql.matchAll(/"id"\s*=\s*\$(\d+)/g)) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.id === val);
    }
    for (const m of sql.matchAll(/"status"\s*=\s*\$(\d+)/g)) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.status === val);
    }
    for (const m of sql.matchAll(/"checkin_date"\s*=\s*\$(\d+)/g)) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.checkinDate === val);
    }
    for (const m of sql.matchAll(/"checkin_date"\s*<=\s*\$(\d+)/g)) {
      const val = String(params[Number(m[1]) - 1]);
      rows = rows.filter((r) => r.checkinDate <= val);
    }
    for (const m of sql.matchAll(/"checkin_date"\s*>=\s*\$(\d+)/g)) {
      const val = String(params[Number(m[1]) - 1]);
      rows = rows.filter((r) => r.checkinDate >= val);
    }
    return rows;
  }

  return {
    pool: {
      query: vi.fn(),
      on:    vi.fn(),
      end:   vi.fn().mockResolvedValue(undefined),
    },
    db: {
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => ({
          where: vi.fn((cond: unknown) => {
            const resolveRows = () => {
              if (table === users) return [state.MOCK_USER];
              if (table === habits) return [state.MOCK_HABIT];
              if (table === checkins) return filterCheckins(cond);
              if (table === badges) return [...state.getBadgeRows()];
              return [];
            };
            const p = Promise.resolve().then(resolveRows);
            return Object.assign(p, {
              orderBy: vi.fn(() => {
                const sorted = Promise.resolve().then(() => {
                  const rows = resolveRows();
                  if (table === checkins) {
                    return (rows as MockCheckinRow[]).sort((a, b) =>
                      a.checkinDate.localeCompare(b.checkinDate),
                    );
                  }
                  return rows;
                });
                return Object.assign(sorted, {
                  limit: vi.fn((n: number) =>
                    Promise.resolve().then(() => {
                      const rows = resolveRows();
                      if (table === checkins) {
                        return (rows as MockCheckinRow[])
                          .sort((a, b) => a.checkinDate.localeCompare(b.checkinDate))
                          .slice(0, n);
                      }
                      return rows.slice(0, n);
                    }),
                  ),
                });
              }),
            });
          }),
        })),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((vals: unknown) => {
          if (table === checkins) {
            const v = vals as Partial<MockCheckinRow> & {
              userId: string;
              habitId: string;
              checkinDate: string;
            };
            const existing = state.getCheckinRows().some(
              (r) =>
                r.userId === v.userId &&
                r.habitId === v.habitId &&
                r.checkinDate === v.checkinDate,
            );
            if (existing) {
              const dupErr = Object.assign(new Error("duplicate key"), { code: "23505" });
              return { returning: vi.fn(async () => { throw dupErr; }) };
            }
            const created: MockCheckinRow = {
              id:             state.allocId(),
              userId:         v.userId,
              habitId:        v.habitId,
              checkinDate:    v.checkinDate,
              checkedAt:      v.checkedAt ?? new Date(),
              lat:            v.lat ?? null,
              lng:            v.lng ?? null,
              accuracyM:      v.accuracyM ?? null,
              distanceM:      v.distanceM ?? null,
              valid:          v.valid ?? true,
              status:         v.status ?? "completed",
              startedAt:      v.startedAt ?? null,
              completedAt:    v.completedAt ?? null,
              startDistanceM: v.startDistanceM ?? null,
              endDistanceM:   v.endDistanceM ?? null,
              startAccuracyM: v.startAccuracyM ?? null,
              endAccuracyM:   v.endAccuracyM ?? null,
              flags:          { ...(v.flags ?? {}) },
              createdAt:      v.createdAt ?? v.startedAt ?? new Date(),
            };
            state.setCheckinRows([...state.getCheckinRows(), created]);
            return { returning: vi.fn(async () => [created]) };
          }

          if (table === badges) {
            const items = (Array.isArray(vals) ? vals : [vals]) as Array<{
              userId: string;
              habitId: string;
              milestone: number;
              earnedDate: string;
            }>;
            return {
              onConflictDoNothing: vi.fn(() => ({
                returning: vi.fn(async () => {
                  const next = [...state.getBadgeRows()];
                  const inserted: Array<{ milestone: number }> = [];
                  for (const item of items) {
                    const dup = next.some(
                      (b) =>
                        b.userId === item.userId &&
                        b.habitId === item.habitId &&
                        b.milestone === item.milestone,
                    );
                    if (!dup) {
                      next.push({ ...item });
                      inserted.push({ milestone: item.milestone });
                    }
                  }
                  state.setBadgeRows(next);
                  return inserted;
                }),
              })),
            };
          }

          return { returning: vi.fn(async () => []) };
        }),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((patch: Record<string, unknown>) => ({
          where: vi.fn((cond: unknown) => {
            const applyUpdate = () => {
              if (table !== checkins) return [];
              const matching = filterCheckins(cond);
              if (matching.length === 0) return [];
              const target = matching[0]!;
              const nextFlags = { ...target.flags };
              const nextPatch: Partial<MockCheckinRow> = {};

              for (const [k, v] of Object.entries(patch)) {
                if (k === "flags") {
                  const q = dialect.sqlToQuery(v as never);
                  const flagKey = q.params.find(
                    (p) => p === "rejectedMock" || p === "rejectedLowAccuracy",
                  ) as string | undefined;
                  if (flagKey) {
                    nextFlags[flagKey] = (nextFlags[flagKey] ?? 0) + 1;
                  }
                  nextPatch.flags = nextFlags;
                } else {
                  (nextPatch as Record<string, unknown>)[k] = v;
                }
              }

              const updated: MockCheckinRow = { ...target, ...nextPatch };
              state.setCheckinRows(
                state.getCheckinRows().map((r) => (r.id === target.id ? updated : r)),
              );
              return [updated];
            };

            const p = Promise.resolve().then(applyUpdate);
            return Object.assign(p, {
              returning: vi.fn(async () => applyUpdate()),
            });
          }),
        })),
      })),
    },
    closeDb: vi.fn().mockResolvedValue(undefined),
  };
});

// ─── Import AFTER mocks ───────────────────────────────────────────────────────

import app from "../src/app";
import { signJwt } from "../src/lib/jwt";
import { setServerClockForTesting } from "../src/lib/date";
import { validateLocation } from "../src/lib/locationValidation";

const GYM = {
  lat: state.MOCK_HABIT.locationLat,
  lng: state.MOCK_HABIT.locationLng,
  radiusM: state.MOCK_HABIT.radiusM,
};

function authHeader(): string {
  return `Bearer ${signJwt({ sub: state.MOCK_USER.id })}`;
}

function completedRow(dateStr: string): MockCheckinRow {
  const created = new Date(`${dateStr}T06:00:00.000Z`);
  return {
    id:             state.allocId(),
    userId:         state.MOCK_USER.id,
    habitId:        state.MOCK_HABIT.id,
    checkinDate:    dateStr,
    checkedAt:      created,
    lat:            GYM.lat,
    lng:            GYM.lng,
    accuracyM:      12,
    distanceM:      8,
    valid:          true,
    status:         "completed",
    startedAt:      created,
    completedAt:    created,
    startDistanceM: 8,
    endDistanceM:   8,
    startAccuracyM: 12,
    endAccuracyM:   12,
    flags:          {},
    createdAt:      created,
  };
}

// ─── Unit tests: validateLocation ────────────────────────────────────────────

describe("validateLocation", () => {
  const nowMs = Date.parse("2026-12-15T12:00:00.000Z");

  it("rejects mocked === true with MOCK_LOCATION", () => {
    expect(
      validateLocation(
        { latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestampMs: nowMs, mocked: true },
        GYM,
        nowMs,
      ),
    ).toEqual({ ok: false, code: "MOCK_LOCATION" });
  });

  it("rejects accuracy 150 and missing accuracy with LOW_ACCURACY", () => {
    expect(
      validateLocation(
        { latitude: GYM.lat, longitude: GYM.lng, accuracy: 150, timestampMs: nowMs, mocked: false },
        GYM,
        nowMs,
      ),
    ).toEqual({ ok: false, code: "LOW_ACCURACY" });

    expect(
      validateLocation(
        { latitude: GYM.lat, longitude: GYM.lng, timestampMs: nowMs },
        GYM,
        nowMs,
      ),
    ).toEqual({ ok: false, code: "LOW_ACCURACY" });
  });

  it("rejects stale timestamp (>60s) and future timestamp (>10s) with STALE_LOCATION", () => {
    expect(
      validateLocation(
        { latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestampMs: nowMs - 61_000 },
        GYM,
        nowMs,
      ),
    ).toEqual({ ok: false, code: "STALE_LOCATION" });

    expect(
      validateLocation(
        { latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestampMs: nowMs + 11_000 },
        GYM,
        nowMs,
      ),
    ).toEqual({ ok: false, code: "STALE_LOCATION" });
  });

  it("rejects point outside radius with NOT_IN_RADIUS and distanceMeters", () => {
    const res = validateLocation(
      { latitude: GYM.lat + 0.005, longitude: GYM.lng, accuracy: 10, timestampMs: nowMs },
      GYM,
      nowMs,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("NOT_IN_RADIUS");
      expect(typeof res.distanceMeters).toBe("number");
      expect(res.distanceMeters!).toBeGreaterThan(GYM.radiusM);
    }
  });

  it("allows legacy payloads missing mocked and timestampMs", () => {
    expect(
      validateLocation(
        { latitude: GYM.lat, longitude: GYM.lng, accuracy: 15 },
        GYM,
        nowMs,
      ),
    ).toEqual({ ok: true, distanceMeters: 0 });
  });
});

// ─── Integration tests: two-step anti-cheat flow ─────────────────────────────

describe("Anti-cheat two-step check-in flow", () => {
  beforeEach(() => {
    state.setCheckinRows([]);
    state.setBadgeRows([]);
    state.resetIds();
    // 2026-12-15 Tue 18:00 IST
    setServerClockForTesting(() => new Date("2026-12-15T12:30:00.000Z"));
  });

  afterEach(() => {
    setServerClockForTesting(null);
  });

  it("start then immediate complete returns 409 TOO_EARLY with remainingSeconds; after 20 min succeeds", async () => {
    const t0 = Date.parse("2026-12-15T12:30:00.000Z"); // 18:00 IST
    setServerClockForTesting(() => new Date(t0));

    // Start (legacy field names also accepted)
    const startRes = await request(app)
      .post("/api/v1/checkins")
      .set("Authorization", authHeader())
      .send({ lat: GYM.lat, lng: GYM.lng, accuracyM: 12 });

    expect(startRes.status).toBe(201);
    expect(startRes.body).toEqual({
      status: "started",
      startedAt: new Date(t0).toISOString(),
      canCompleteAt: new Date(t0 + 20 * 60_000).toISOString(),
      minStayMinutes: 20,
    });

    // Summary reflects started status
    const sumStarted = await request(app)
      .get("/api/v1/habits/gym/summary")
      .set("Authorization", authHeader());
    expect(sumStarted.status).toBe(200);
    expect(sumStarted.body.todayStatus).toBe("started");
    expect(sumStarted.body.startedAt).toBe(new Date(t0).toISOString());
    expect(sumStarted.body.canCompleteAt).toBe(new Date(t0 + 20 * 60_000).toISOString());
    expect(sumStarted.body.minStayMinutes).toBe(20);
    expect(sumStarted.body.totalCheckins).toBe(0);

    // Immediate complete -> TOO_EARLY
    const earlyRes = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 12, timestamp: t0, mocked: false });

    expect(earlyRes.status).toBe(409);
    expect(earlyRes.body.error.code).toBe("TOO_EARLY");
    expect(earlyRes.body.error.remainingSeconds).toBe(1200);

    // Advance injected server clock by 20 min (never sleep)
    const t20 = t0 + 20 * 60_000;
    setServerClockForTesting(() => new Date(t20));

    const completeRes = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: t20, mocked: false });

    expect(completeRes.status).toBe(201);
    expect(completeRes.body.checkin.checkinDate).toBe("2026-12-15");
    expect(completeRes.body.distanceM).toBe(0);
    expect(completeRes.body.currentStreak).toBe(1);
    expect(completeRes.body.newBadges).toEqual([]);

    // Complete twice -> ALREADY_COMPLETED
    const secondComplete = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: t20, mocked: false });

    expect(secondComplete.status).toBe(409);
    expect(secondComplete.body.error.code).toBe("ALREADY_COMPLETED");
  });

  it("complete without start returns 409 NOT_STARTED", async () => {
    const res = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({
        latitude: GYM.lat,
        longitude: GYM.lng,
        accuracy: 10,
        timestamp: Date.parse("2026-12-15T12:30:00.000Z"),
        mocked: false,
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("NOT_STARTED");
  });

  it("start twice is idempotent and never creates a second row", async () => {
    const t0 = Date.parse("2026-12-15T12:30:00.000Z");
    setServerClockForTesting(() => new Date(t0));

    const first = await request(app)
      .post("/api/v1/checkins")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 12, timestamp: t0, mocked: false });
    expect(first.status).toBe(201);

    setServerClockForTesting(() => new Date(t0 + 5 * 60_000));
    const second = await request(app)
      .post("/api/v1/checkins")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 12, timestamp: t0 + 5 * 60_000, mocked: false });

    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(state.getCheckinRows()).toHaveLength(1);
  });

  it("started row from yesterday is NOT counted, NOT deleted, and treated as a miss under grace rules", async () => {
    // Mon Dec 14 left as 'started', Sun Dec 13 rest, Sat Dec 12 completed
    state.setCheckinRows([
      completedRow("2026-12-12"),
      {
        ...completedRow("2026-12-14"),
        status: "started",
        completedAt: null,
      },
    ]);
    // Tue Dec 15 18:00 IST (well past 03:00 IST cutoff)
    setServerClockForTesting(() => new Date("2026-12-15T12:30:00.000Z"));

    const sumRes = await request(app)
      .get("/api/v1/habits/gym/summary")
      .set("Authorization", authHeader());
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.totalCheckins).toBe(1);
    expect(sumRes.body.currentStreak).toBe(1);
    expect(sumRes.body.graceUsedThisMonth).toBe(1); // Dec 14 forgiven via grace
    expect(sumRes.body.todayStatus).toBe("none");

    const histRes = await request(app)
      .get("/api/v1/habits/gym/history?month=2026-12")
      .set("Authorization", authHeader());
    expect(histRes.status).toBe(200);
    const dec14 = histRes.body.days.find((d: { date: string }) => d.date === "2026-12-14");
    expect(dec14.status).toBe("grace");

    // Started row from yesterday is preserved, never deleted
    expect(state.getCheckinRows().find((r) => r.checkinDate === "2026-12-14")?.status).toBe("started");

    // Past 03:00 IST -> cannot complete yesterday's started row
    const compRes = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({
        latitude: GYM.lat,
        longitude: GYM.lng,
        accuracy: 10,
        timestamp: Date.parse("2026-12-15T12:30:00.000Z"),
      });
    expect(compRes.status).toBe(409);
    expect(compRes.body.error.code).toBe("NOT_STARTED");
  });

  it("old backfilled completed rows stay counted and badge is awarded only at Complete", async () => {
    // 2 backfilled old completed rows (Fri Dec 11, Sat Dec 12), Sun Dec 13 rest, today Mon Dec 14
    state.setCheckinRows([completedRow("2026-12-11"), completedRow("2026-12-12")]);
    const t0 = Date.parse("2026-12-14T12:30:00.000Z"); // Mon 18:00 IST
    setServerClockForTesting(() => new Date(t0));

    // Before completing today -> 2 completed, no badge
    const sumBefore = await request(app)
      .get("/api/v1/habits/gym/summary")
      .set("Authorization", authHeader());
    expect(sumBefore.body.totalCheckins).toBe(2);
    expect(sumBefore.body.currentStreak).toBe(2);

    // Start today -> still no badge awarded
    const startRes = await request(app)
      .post("/api/v1/checkins")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: t0, mocked: false });
    expect(startRes.status).toBe(201);
    expect(state.getBadgeRows()).toHaveLength(0);

    // Complete after 20 min -> 3-day streak, badge [3] awarded now
    const t20 = t0 + 20 * 60_000;
    setServerClockForTesting(() => new Date(t20));
    const completeRes = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: t20, mocked: false });

    expect(completeRes.status).toBe(201);
    expect(completeRes.body.currentStreak).toBe(3);
    expect(completeRes.body.justReachedMilestone).toBe(3);
    expect(completeRes.body.newBadges).toEqual([3]);
    expect(state.getBadgeRows()).toHaveLength(1);
  });

  it("month boundary at IST midnight: start 23:55 Nov 30, complete 00:20 Dec 1 counts for 2026-11-30", async () => {
    // 2026-11-30 23:55 IST = 2026-11-30T18:25:00.000Z
    const tStart = Date.parse("2026-11-30T18:25:00.000Z");
    setServerClockForTesting(() => new Date(tStart));

    const startRes = await request(app)
      .post("/api/v1/checkins")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: tStart, mocked: false });
    expect(startRes.status).toBe(201);

    // 2026-12-01 00:20 IST = 2026-11-30T18:50:00.000Z (25 minutes later, before 03:00 IST)
    const tComplete = Date.parse("2026-11-30T18:50:00.000Z");
    setServerClockForTesting(() => new Date(tComplete));

    const completeRes = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: tComplete, mocked: false });

    expect(completeRes.status).toBe(201);
    expect(completeRes.body.checkin.checkinDate).toBe("2026-11-30");
    expect(completeRes.body.currentStreak).toBe(1);
  });

  it("records rejectedMock and rejectedLowAccuracy counts in flags on Complete", async () => {
    const t0 = Date.parse("2026-12-15T12:30:00.000Z");
    setServerClockForTesting(() => new Date(t0));

    await request(app)
      .post("/api/v1/checkins")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: t0, mocked: false });

    const t20 = t0 + 20 * 60_000;
    setServerClockForTesting(() => new Date(t20));

    const mockRes = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 10, timestamp: t20, mocked: true });
    expect(mockRes.status).toBe(422);
    expect(mockRes.body.error.code).toBe("MOCK_LOCATION");

    const lowAccRes = await request(app)
      .post("/api/v1/habits/gym/checkin/complete")
      .set("Authorization", authHeader())
      .send({ latitude: GYM.lat, longitude: GYM.lng, accuracy: 150, timestamp: t20, mocked: false });
    expect(lowAccRes.status).toBe(422);
    expect(lowAccRes.body.error.code).toBe("LOW_ACCURACY");

    expect(state.getCheckinRows()[0]?.flags).toEqual({
      rejectedMock: 1,
      rejectedLowAccuracy: 1,
    });
  });
});
