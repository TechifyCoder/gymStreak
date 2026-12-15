import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// ─── Shared in-memory DB state ───────────────────────────────────────────────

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

  let checkinRows: Array<{
    id: string;
    userId: string;
    habitId: string;
    checkinDate: string;
    checkedAt: Date;
    distanceM: number;
    accuracyM: number;
    valid: boolean;
    status: "started" | "completed";
    startedAt: Date;
    completedAt: Date | null;
    startDistanceM: number | null;
    endDistanceM: number | null;
    startAccuracyM: number | null;
    endAccuracyM: number | null;
    flags: Record<string, number>;
    createdAt: Date;
  }> = [];
  let badgeRows: Array<{ userId: string; habitId: string; milestone: number; earnedDate: string }> = [];
  let throwOnBadgeInsert = false;
  let todayMock = "2026-03-18";

  const makeRow = (d: string, status: "started" | "completed" = "completed") => ({
    id: `checkin-${d}`,
    userId: MOCK_USER.id,
    habitId: MOCK_HABIT.id,
    checkinDate: d,
    checkedAt: new Date(`${d}T06:00:00.000Z`),
    distanceM: 10,
    accuracyM: 10,
    valid: true,
    status,
    startedAt: new Date(`${d}T06:00:00.000Z`),
    completedAt: status === "completed" ? new Date(`${d}T06:25:00.000Z`) : null,
    startDistanceM: 10,
    endDistanceM: status === "completed" ? 10 : null,
    startAccuracyM: 10,
    endAccuracyM: status === "completed" ? 10 : null,
    flags: {},
    createdAt: new Date(`${d}T06:00:00.000Z`),
  });

  return {
    MOCK_USER,
    MOCK_HABIT,
    getCheckinRows: () => checkinRows,
    setCheckinRows: (rows: typeof checkinRows) => { checkinRows = [...rows]; },
    setCheckinDates: (dates: string[]) => { checkinRows = dates.map((d) => makeRow(d, "completed")); },
    getBadgeRows: () => badgeRows,
    setBadgeRows: (rows: Array<{ userId: string; habitId: string; milestone: number; earnedDate: string }>) => {
      badgeRows = [...rows];
    },
    setThrowOnBadgeInsert: (v: boolean) => { throwOnBadgeInsert = v; },
    shouldThrowOnBadgeInsert: () => throwOnBadgeInsert,
    getTodayMock: () => todayMock,
    setTodayMock: (d: string) => { todayMock = d; },
  };
});

// ─── Mock: date (deterministic "today") ───────────────────────────────────────

vi.mock("../src/lib/date", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/date")>("../src/lib/date");
  return {
    ...actual,
    todayInKolkata: () => state.getTodayMock(),
  };
});

// ─── Mock: DB client backed by in-memory state ────────────────────────────────

vi.mock("../src/db/client", async () => {
  const { badges, checkins, habits, users } = await import("../src/db/schema");
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();

  function filterCheckinsByCondition(cond: unknown) {
    let rows = [...state.getCheckinRows()];
    if (!cond) return rows;
    const { sql, params } = dialect.sqlToQuery(cond as never);
    // Match status = 'completed' when requested
    const statusParamIdx = [...sql.matchAll(/"status"\s*=\s*\$(\d+)/g)];
    for (const m of statusParamIdx) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.status === val);
    }
    const dateParamIdx = [...sql.matchAll(/"checkin_date"\s*=\s*\$(\d+)/g)];
    for (const m of dateParamIdx) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.checkinDate === val);
    }
    return rows;
  }

  return {
    pool: {
      query: vi.fn(),
      on: vi.fn(),
      end: vi.fn().mockResolvedValue(undefined),
    },
    db: {
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => ({
          where: vi.fn(async (cond: unknown) => {
            if (table === users) return [state.MOCK_USER];
            if (table === habits) return [state.MOCK_HABIT];
            if (table === checkins) {
              return filterCheckinsByCondition(cond);
            }
            if (table === badges) {
              return state.getBadgeRows().map((b) => ({
                milestone: b.milestone,
                earnedDate: b.earnedDate,
              }));
            }
            return [];
          }),
        })),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((vals: unknown) => {
          if (table === checkins) {
            const v = vals as {
              userId: string;
              habitId: string;
              checkinDate: string;
              checkedAt: Date;
              distanceM: number;
              accuracyM: number | null;
              valid: boolean;
              status: "started" | "completed";
              startedAt: Date;
              completedAt: Date | null;
              startDistanceM: number | null;
              startAccuracyM: number | null;
              flags: Record<string, number>;
            };
            const created = {
              id: `checkin-${v.checkinDate}`,
              userId: v.userId,
              habitId: v.habitId,
              checkinDate: v.checkinDate,
              checkedAt: v.checkedAt,
              distanceM: v.distanceM,
              accuracyM: v.accuracyM ?? 0,
              valid: v.valid,
              status: v.status,
              startedAt: v.startedAt,
              completedAt: v.completedAt,
              startDistanceM: v.startDistanceM,
              endDistanceM: null,
              startAccuracyM: v.startAccuracyM,
              endAccuracyM: null,
              flags: v.flags ?? {},
              createdAt: v.startedAt,
            };
            state.setCheckinRows([...state.getCheckinRows(), created]);
            return {
              returning: vi.fn(async () => [created]),
            };
          }

          if (table === badges) {
            const items = Array.isArray(vals) ? vals : [vals];
            return {
              onConflictDoNothing: vi.fn(() => ({
                returning: vi.fn(async () => {
                  if (state.shouldThrowOnBadgeInsert()) {
                    throw new Error("Simulated badges table failure");
                  }
                  const existing = state.getBadgeRows();
                  const inserted: Array<{ milestone: number }> = [];
                  const next = [...existing];
                  for (const item of items as Array<{
                    userId: string;
                    habitId: string;
                    milestone: number;
                    earnedDate: string;
                  }>) {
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

          return {
            returning: vi.fn(async () => []),
          };
        }),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((patch: Record<string, unknown>) => ({
          where: vi.fn((cond: unknown) => ({
            returning: vi.fn(async () => {
              if (table !== checkins) return [];
              const matching = filterCheckinsByCondition(cond);
              if (matching.length === 0) return [];
              const target = matching[0]!;
              const updated = {
                ...target,
                ...(patch as Partial<typeof target>),
              };
              state.setCheckinRows(
                state.getCheckinRows().map((r) => (r.id === target.id ? updated : r)),
              );
              return [updated];
            }),
          })),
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
import { awardBadges } from "../src/services/badges.service";
import { computeStreak } from "../src/lib/streak";
import { MILESTONES } from "../src/config/streak";

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe("awardBadges & GET /api/v1/habits/gym/badges", () => {
  beforeEach(() => {
    state.setCheckinDates([]);
    state.setBadgeRows([]);
    state.setThrowOnBadgeInsert(false);
    state.setTodayMock("2026-03-18");
  });

  it("awards 3 on reaching 3, then 7 on reaching 7", async () => {
    // 2026-03-16 Mon, 17 Tue, 18 Wed
    state.setTodayMock("2026-03-18");
    state.setCheckinDates(["2026-03-16", "2026-03-17", "2026-03-18"]);

    const first = await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id);
    expect(first).toEqual([3]);

    // Continue through Sat Mar 21 + Mon Mar 23 (Sun 22 is rest) -> 7-day streak
    state.setTodayMock("2026-03-23");
    state.setCheckinDates([
      "2026-03-16", "2026-03-17", "2026-03-18",
      "2026-03-19", "2026-03-20", "2026-03-21",
      "2026-03-23",
    ]);

    const second = await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id);
    expect(second).toEqual([7]);
    expect(state.getBadgeRows()).toEqual([
      {
        userId: state.MOCK_USER.id,
        habitId: state.MOCK_HABIT.id,
        milestone: 3,
        earnedDate: "2026-03-18",
      },
      {
        userId: state.MOCK_USER.id,
        habitId: state.MOCK_HABIT.id,
        milestone: 7,
        earnedDate: "2026-03-23",
      },
    ]);
  });

  it("reaching 7 in one go awards both 3 and 7 with exact earned dates", async () => {
    state.setTodayMock("2026-03-23");
    state.setCheckinDates([
      "2026-03-16", "2026-03-17", "2026-03-18",
      "2026-03-19", "2026-03-20", "2026-03-21",
      "2026-03-23",
    ]);

    const inserted = await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id);
    expect(inserted).toEqual([3, 7]);
    expect(state.getBadgeRows().map((b) => ({ m: b.milestone, d: b.earnedDate }))).toEqual([
      { m: 3, d: "2026-03-18" },
      { m: 7, d: "2026-03-23" },
    ]);
  });

  it("calling awardBadges twice is idempotent and inserts nothing new", async () => {
    state.setTodayMock("2026-03-23");
    state.setCheckinDates([
      "2026-03-16", "2026-03-17", "2026-03-18",
      "2026-03-19", "2026-03-20", "2026-03-21",
      "2026-03-23",
    ]);

    expect(await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id)).toEqual([3, 7]);
    expect(await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id)).toEqual([]);
    expect(state.getBadgeRows()).toHaveLength(2);
  });

  it("keeps earned badges after the streak resets to 0", async () => {
    // 3-day streak Mar 2..4, then 5+ missed days -> streak resets to 0
    state.setTodayMock("2026-03-04");
    state.setCheckinDates(["2026-03-02", "2026-03-03", "2026-03-04"]);
    expect(await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id)).toEqual([3]);

    state.setTodayMock("2026-03-15");
    expect(await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id)).toEqual([]);

    const token = signJwt({ sub: state.MOCK_USER.id });
    const res = await request(app)
      .get("/api/v1/habits/gym/badges")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.currentStreak).toBe(0);
    expect(res.body.bestStreak).toBe(3);
    expect(res.body.nextMilestone).toBe(3);
    expect(res.body.daysToNext).toBe(3);
    expect(res.body.badges).toHaveLength(MILESTONES.length);
    const b3 = res.body.badges.find((b: { milestone: number }) => b.milestone === 3);
    expect(b3).toEqual({
      milestone: 3,
      tier: "bronze",
      earned: true,
      earnedDate: "2026-03-04",
    });
  });

  it("backfills history older than the feature with correct earned_date on GET /habits/gym/badges", async () => {
    // Pre-existing check-ins, empty badges table
    state.setTodayMock("2026-03-23");
    state.setCheckinDates([
      "2026-03-16", "2026-03-17", "2026-03-18",
      "2026-03-19", "2026-03-20", "2026-03-21",
      "2026-03-23",
    ]);
    expect(state.getBadgeRows()).toHaveLength(0);

    const token = signJwt({ sub: state.MOCK_USER.id });
    const res = await request(app)
      .get("/api/v1/habits/gym/badges")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.currentStreak).toBe(7);
    expect(res.body.bestStreak).toBe(7);
    expect(res.body.nextMilestone).toBe(14);
    expect(res.body.daysToNext).toBe(7);
    expect(res.body.badges[0]).toEqual({
      milestone: 3,
      tier: "bronze",
      earned: true,
      earnedDate: "2026-03-18",
    });
    expect(res.body.badges[1]).toEqual({
      milestone: 7,
      tier: "bronze",
      earned: true,
      earnedDate: "2026-03-23",
    });
    expect(res.body.badges[2]).toEqual({
      milestone: 14,
      tier: "silver",
      earned: false,
      earnedDate: null,
    });
    expect(state.getBadgeRows()).toHaveLength(2);
  });

  it("two different runs reaching 7 produce ONE badge with the FIRST earned date", async () => {
    const run1 = [
      "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05",
      "2026-03-06", "2026-03-07",
      // Sun 2026-03-08 rest
      "2026-03-09", // Run 1 hits 7 here
    ];
    // Gap Mar 10..14 resets streak
    const run2 = [
      "2026-03-16", "2026-03-17", "2026-03-18", "2026-03-19",
      "2026-03-20", "2026-03-21",
      // Sun 2026-03-22 rest
      "2026-03-23", // Run 2 hits 7 here
    ];
    const allDates = [...run1, ...run2];
    const s = computeStreak(allDates, "2026-03-23", [0]);
    expect(s.milestoneDates[3]).toBe("2026-03-04");
    expect(s.milestoneDates[7]).toBe("2026-03-09");

    state.setTodayMock("2026-03-23");
    state.setCheckinDates(allDates);
    const inserted = await awardBadges(state.MOCK_USER.id, state.MOCK_HABIT.id);
    expect(inserted).toEqual([3, 7]);
    const rows = state.getBadgeRows().filter((b) => b.milestone === 7);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.earnedDate).toBe("2026-03-09");
  });

  it("POST /api/v1/habits/gym/checkin/complete still returns 201 when awardBadges fails (and Start never awards)", async () => {
    // 2026-03-16 Mon, 17 Tue -> today Wed 18 reaches 3 only on Complete
    const startMs = new Date("2026-03-18T06:00:00.000Z").getTime(); // 11:30 IST
    setServerClockForTesting(() => new Date(startMs));
    state.setTodayMock("2026-03-18");
    state.setCheckinDates(["2026-03-16", "2026-03-17"]);
    state.setThrowOnBadgeInsert(true);

    try {
      const token = signJwt({ sub: state.MOCK_USER.id });
      const startRes = await request(app)
        .post("/api/v1/checkins")
        .set("Authorization", `Bearer ${token}`)
        .send({
          lat: state.MOCK_HABIT.locationLat,
          lng: state.MOCK_HABIT.locationLng,
          accuracyM: 10,
        });

      expect(startRes.status).toBe(201);
      expect(startRes.body.status).toBe("started");
      expect(state.getBadgeRows()).toHaveLength(0);

      setServerClockForTesting(() => new Date(startMs + 20 * 60_000));
      const completeRes = await request(app)
        .post("/api/v1/habits/gym/checkin/complete")
        .set("Authorization", `Bearer ${token}`)
        .send({
          latitude: state.MOCK_HABIT.locationLat,
          longitude: state.MOCK_HABIT.locationLng,
          accuracy: 10,
          timestamp: startMs + 20 * 60_000,
          mocked: false,
        });

      expect(completeRes.status).toBe(201);
      expect(completeRes.body.currentStreak).toBe(3);
      expect(completeRes.body.justReachedMilestone).toBe(3);
      expect(completeRes.body.newBadges).toEqual([]);
    } finally {
      setServerClockForTesting(null);
    }
  });
});
