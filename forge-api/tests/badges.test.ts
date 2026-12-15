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

  let checkinDates: string[] = [];
  let badgeRows: Array<{ userId: string; habitId: string; milestone: number; earnedDate: string }> = [];
  let throwOnBadgeInsert = false;
  let todayMock = "2026-03-18";

  return {
    MOCK_USER,
    MOCK_HABIT,
    getCheckinDates: () => checkinDates,
    setCheckinDates: (dates: string[]) => { checkinDates = [...dates]; },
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

  return {
    pool: {
      query: vi.fn(),
      on: vi.fn(),
      end: vi.fn().mockResolvedValue(undefined),
    },
    db: {
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => ({
          where: vi.fn(async () => {
            if (table === users) return [state.MOCK_USER];
            if (table === habits) return [state.MOCK_HABIT];
            if (table === checkins) {
              return state.getCheckinDates().map((d) => ({ checkinDate: d }));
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
            const v = vals as { checkinDate: string; distanceM: number; accuracyM: number; valid: boolean };
            state.setCheckinDates([...state.getCheckinDates(), v.checkinDate]);
            return {
              returning: vi.fn(async () => [
                {
                  id: "checkin-1",
                  checkinDate: v.checkinDate,
                  distanceM: v.distanceM,
                  accuracyM: v.accuracyM,
                  valid: v.valid,
                },
              ]),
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
    },
    closeDb: vi.fn().mockResolvedValue(undefined),
  };
});

// ─── Import AFTER mocks ───────────────────────────────────────────────────────

import app from "../src/app";
import { signJwt } from "../src/lib/jwt";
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

  it("POST /api/v1/checkins still returns 201 when awardBadges fails", async () => {
    // 2026-03-16 Mon, 17 Tue -> today Wed 18 reaches 3
    state.setTodayMock("2026-03-18");
    state.setCheckinDates(["2026-03-16", "2026-03-17"]);
    state.setThrowOnBadgeInsert(true);

    const token = signJwt({ sub: state.MOCK_USER.id });
    const res = await request(app)
      .post("/api/v1/checkins")
      .set("Authorization", `Bearer ${token}`)
      .send({
        lat: state.MOCK_HABIT.locationLat,
        lng: state.MOCK_HABIT.locationLng,
        accuracyM: 10,
      });

    expect(res.status).toBe(201);
    expect(res.body.currentStreak).toBe(3);
    expect(res.body.justReachedMilestone).toBe(3);
    expect(res.body.newBadges).toEqual([]);
  });
});
