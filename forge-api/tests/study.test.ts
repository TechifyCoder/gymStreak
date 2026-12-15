import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

// ─── Shared in-memory DB state ───────────────────────────────────────────────

interface MockHabitRow {
  id:          string;
  userId:      string;
  slug:        string;
  name:        string;
  offWeekdays: number[];
  locationLat: number | null;
  locationLng: number | null;
  radiusM:     number;
  createdAt:   Date;
}

interface MockStudyRow {
  id:              string;
  userId:          string;
  startedAt:       Date;
  endedAt:         Date;
  dayIst:          string;
  verifiedSeconds: number;
  frameCount:      number;
  intervalSeconds: number;
  flags:           Record<string, boolean>;
  createdAt:       Date;
}

interface MockCheckinRow {
  id:          string;
  userId:      string;
  habitId:     string;
  checkinDate: string;
  checkedAt:   Date;
  valid:       boolean;
  status:      "started" | "completed";
  startedAt:   Date;
  completedAt: Date | null;
  createdAt:   Date;
}

interface MockBadgeRow {
  userId:     string;
  habitId:    string;
  milestone:  number;
  earnedDate: string;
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

  const GYM_HABIT: MockHabitRow = {
    id:          "22222222-2222-2222-2222-222222222222",
    userId:      MOCK_USER.id,
    slug:        "gym",
    name:        "Gym",
    offWeekdays: [0],
    locationLat: 22.7196,
    locationLng: 75.8577,
    radiusM:     150,
    createdAt:   new Date("2026-01-01T00:00:00.000Z"),
  };

  let habitRows: MockHabitRow[] = [GYM_HABIT];
  let studyRows: MockStudyRow[] = [];
  let checkinRows: MockCheckinRow[] = [];
  let badgeRows: MockBadgeRow[] = [];

  return {
    MOCK_USER,
    GYM_HABIT,
    getHabitRows: () => habitRows,
    setHabitRows: (rows: MockHabitRow[]) => { habitRows = [...rows]; },
    getStudyRows: () => studyRows,
    setStudyRows: (rows: MockStudyRow[]) => { studyRows = [...rows]; },
    getCheckinRows: () => checkinRows,
    setCheckinRows: (rows: MockCheckinRow[]) => { checkinRows = [...rows]; },
    getBadgeRows: () => badgeRows,
    setBadgeRows: (rows: MockBadgeRow[]) => { badgeRows = [...rows]; },
  };
});

// ─── Drizzle-aware in-memory DB mock ─────────────────────────────────────────

vi.mock("../src/db/client", async () => {
  const { badges, checkins, habits, studySessions, users } = await import("../src/db/schema");
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();

  function filterHabits(cond: unknown): MockHabitRow[] {
    let rows = [...state.getHabitRows()];
    if (!cond) return rows;
    const { sql, params } = dialect.sqlToQuery(cond as never);
    for (const m of sql.matchAll(/"slug"\s*=\s*\$(\d+)/g)) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.slug === val);
    }
    return rows;
  }

  function filterStudy(cond: unknown): MockStudyRow[] {
    let rows = [...state.getStudyRows()];
    if (!cond) return rows;
    const { sql, params } = dialect.sqlToQuery(cond as never);
    for (const m of sql.matchAll(/"id"\s*=\s*\$(\d+)/g)) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.id === val);
    }
    return rows;
  }

  function filterCheckins(cond: unknown): MockCheckinRow[] {
    let rows = [...state.getCheckinRows()];
    if (!cond) return rows;
    const { sql, params } = dialect.sqlToQuery(cond as never);
    for (const m of sql.matchAll(/"status"\s*=\s*\$(\d+)/g)) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.status === val);
    }
    for (const m of sql.matchAll(/"checkin_date"\s*=\s*\$(\d+)/g)) {
      const val = params[Number(m[1]) - 1];
      rows = rows.filter((r) => r.checkinDate === val);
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
              if (table === habits) return filterHabits(cond);
              if (table === studySessions) return filterStudy(cond);
              if (table === checkins) return filterCheckins(cond);
              if (table === badges) return [...state.getBadgeRows()];
              return [];
            };

            const p = Promise.resolve().then(resolveRows);
            return Object.assign(p, {
              orderBy: vi.fn(() => {
                const ordered = Promise.resolve().then(() => {
                  const rows = resolveRows();
                  if (table === studySessions) {
                    return (rows as MockStudyRow[]).sort(
                      (a, b) => b.startedAt.getTime() - a.startedAt.getTime(),
                    );
                  }
                  return rows;
                });
                return Object.assign(ordered, {
                  limit: vi.fn((n: number) =>
                    Promise.resolve().then(() => {
                      const rows = resolveRows();
                      if (table === studySessions) {
                        return (rows as MockStudyRow[])
                          .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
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
          if (table === habits) {
            const v = vals as Partial<MockHabitRow> & { userId: string; slug: string; name: string };
            const insertFn = () => {
              const dup = state.getHabitRows().some((h) => h.userId === v.userId && h.slug === v.slug);
              if (dup) return [];
              const row: MockHabitRow = {
                id:          "33333333-3333-3333-3333-333333333333",
                userId:      v.userId,
                slug:        v.slug,
                name:        v.name,
                offWeekdays: v.offWeekdays ?? [],
                locationLat: null,
                locationLng: null,
                radiusM:     v.radiusM ?? 150,
                createdAt:   new Date("2026-12-15T00:00:00.000Z"),
              };
              state.setHabitRows([...state.getHabitRows(), row]);
              return [row];
            };
            return {
              onConflictDoNothing: vi.fn(() => ({
                returning: vi.fn(async () => insertFn()),
              })),
              returning: vi.fn(async () => insertFn()),
            };
          }

          if (table === studySessions) {
            const v = vals as Omit<MockStudyRow, "createdAt">;
            const dup = state.getStudyRows().some((r) => r.id === v.id);
            if (dup) {
              const dupErr = Object.assign(new Error("duplicate key"), { code: "23505" });
              return { returning: vi.fn(async () => { throw dupErr; }) };
            }
            const created: MockStudyRow = {
              ...v,
              flags:     { ...(v.flags ?? {}) },
              createdAt: new Date(),
            };
            state.setStudyRows([...state.getStudyRows(), created]);
            return { returning: vi.fn(async () => [created]) };
          }

          if (table === badges) {
            const items = (Array.isArray(vals) ? vals : [vals]) as MockBadgeRow[];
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
    },
    closeDb: vi.fn().mockResolvedValue(undefined),
  };
});

// ─── Import AFTER mocks ───────────────────────────────────────────────────────

import app from "../src/app";
import { signJwt } from "../src/lib/jwt";
import { setServerClockForTesting } from "../src/lib/date";
import { validateStudySession } from "../src/lib/studyValidation";

function authHeader(): string {
  return `Bearer ${signJwt({ sub: state.MOCK_USER.id })}`;
}

const UUID_1 = "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const UUID_2 = "aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const UUID_3 = "aaaaaaa3-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const UUID_4 = "aaaaaaa4-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
const UUID_5 = "aaaaaaa5-aaaa-4aaa-8aaa-aaaaaaaaaaa5";
const UUID_6 = "aaaaaaa6-aaaa-4aaa-8aaa-aaaaaaaaaaa6";

function makeGymCheckin(dateStr: string): MockCheckinRow {
  const dt = new Date(`${dateStr}T06:00:00.000Z`);
  return {
    id:          `gym-${dateStr}`,
    userId:      state.MOCK_USER.id,
    habitId:     state.GYM_HABIT.id,
    checkinDate: dateStr,
    checkedAt:   dt,
    valid:       true,
    status:      "completed",
    startedAt:   dt,
    completedAt: dt,
    createdAt:   dt,
  };
}

describe("validateStudySession", () => {
  const nowMs = Date.parse("2026-12-15T12:00:00.000Z"); // 17:30 IST

  it("rejects future end time (>5 min) with BAD_TIMES", () => {
    const res = validateStudySession(
      {
        startedAt:         new Date(nowMs - 30 * 60_000).toISOString(),
        endedAt:           new Date(nowMs + 6 * 60_000).toISOString(),
        verifiedSeconds:   1800,
        frameCount:        60,
        intervalSeconds:   30,
        clockDriftSeconds: 0,
      },
      nowMs,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("BAD_TIMES");
  });

  it("rejects endedAt <= startedAt and started 4 days ago (IST) with BAD_TIMES", () => {
    const same = validateStudySession(
      {
        startedAt:         new Date(nowMs - 10_000).toISOString(),
        endedAt:           new Date(nowMs - 10_000).toISOString(),
        verifiedSeconds:   0,
        frameCount:        0,
        intervalSeconds:   30,
        clockDriftSeconds: 0,
      },
      nowMs,
    );
    expect(same.ok).toBe(false);
    if (!same.ok) expect(same.code).toBe("BAD_TIMES");

    // 4 days before 2026-12-15 IST = 2026-12-11
    const fourDaysAgo = validateStudySession(
      {
        startedAt:         "2026-12-11T10:00:00.000Z",
        endedAt:           "2026-12-11T10:30:00.000Z",
        verifiedSeconds:   1800,
        frameCount:        60,
        intervalSeconds:   30,
        clockDriftSeconds: 0,
      },
      nowMs,
    );
    expect(fourDaysAgo.ok).toBe(false);
    if (!fourDaysAgo.ok) expect(fourDaysAgo.code).toBe("BAD_TIMES");
  });

  it("rejects 13-hour session with TOO_LONG", () => {
    const res = validateStudySession(
      {
        startedAt:         new Date(nowMs - 13 * 3600_000).toISOString(),
        endedAt:           new Date(nowMs).toISOString(),
        verifiedSeconds:   1800,
        frameCount:        1560,
        intervalSeconds:   30,
        clockDriftSeconds: 0,
      },
      nowMs,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("TOO_LONG");
  });

  it("rejects bad interval, negative values, and non-integer frameCount with BAD_NUMBERS", () => {
    const base = {
      startedAt:         new Date(nowMs - 30 * 60_000).toISOString(),
      endedAt:           new Date(nowMs).toISOString(),
      verifiedSeconds:   1800,
      frameCount:        60,
      intervalSeconds:   30,
      clockDriftSeconds: 0,
    };

    const badInterval = validateStudySession({ ...base, intervalSeconds: 15 }, nowMs);
    expect(badInterval.ok).toBe(false);
    if (!badInterval.ok) expect(badInterval.code).toBe("BAD_NUMBERS");

    const neg = validateStudySession({ ...base, verifiedSeconds: -1 }, nowMs);
    expect(neg.ok).toBe(false);
    if (!neg.ok) expect(neg.code).toBe("BAD_NUMBERS");

    const nonInt = validateStudySession({ ...base, frameCount: 10.5 }, nowMs);
    expect(nonInt.ok).toBe(false);
    if (!nonInt.ok) expect(nonInt.code).toBe("BAD_NUMBERS");
  });

  it("clamps verifiedSeconds to min(verified, frameCount * interval, elapsed) and sets lowFrames/clockDrift flags", () => {
    // Elapsed = 30 min = 1800s; expected frames = 60; actual frames = 30 (< 0.6 * 60 = 36) -> lowFrames
    // maxFromFrames = 30 * 30 = 900s -> clamped from 5000 to 900
    const res = validateStudySession(
      {
        startedAt:         new Date(nowMs - 30 * 60_000).toISOString(),
        endedAt:           new Date(nowMs).toISOString(),
        verifiedSeconds:   5000,
        frameCount:        30,
        intervalSeconds:   30,
        clockDriftSeconds: -150,
      },
      nowMs,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.verifiedSeconds).toBe(900);
      expect(res.value.flags).toEqual({ lowFrames: true, clockDrift: true });
    }
  });
});

describe("Study mode endpoints & Gym parity", () => {
  beforeEach(() => {
    state.setHabitRows([state.GYM_HABIT]);
    state.setStudyRows([]);
    state.setCheckinRows([]);
    state.setBadgeRows([]);
    // 2026-12-15 Tue 18:00 IST
    setServerClockForTesting(() => new Date("2026-12-15T12:30:00.000Z"));
  });

  afterEach(() => {
    setServerClockForTesting(null);
  });

  it("duplicate POST with same id is idempotent and returns 200 without duplicating", async () => {
    const body = {
      id:                UUID_1,
      startedAt:         "2026-12-15T11:30:00.000Z",
      endedAt:           "2026-12-15T12:00:00.000Z",
      verifiedSeconds:   1800,
      frameCount:        60,
      intervalSeconds:   30,
      clockDriftSeconds: 0,
    };

    const first = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send(body);
    expect(first.status).toBe(201);
    expect(first.body.session.id).toBe(UUID_1);
    expect(first.body.summary.goalMet).toBe(true);
    expect(first.body.summary.currentStreak).toBe(1);

    const second = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send(body);
    expect(second.status).toBe(200);
    expect(second.body.session.id).toBe(UUID_1);
    expect(second.body.newBadges).toEqual([]);
    expect(state.getStudyRows()).toHaveLength(1);
  });

  it("two sessions in one day sum toward goal (29 min does not count, 30 min does)", async () => {
    // 17 min = 1020s
    await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_1,
        startedAt: "2026-12-15T08:00:00.000Z",
        endedAt:   "2026-12-15T08:17:00.000Z",
        verifiedSeconds: 1020,
        frameCount: 34,
        intervalSeconds: 30,
        clockDriftSeconds: 0,
      });

    // + 12 min = 720s -> total 1740s (29 min) -> NOT met
    const s29 = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_2,
        startedAt: "2026-12-15T09:00:00.000Z",
        endedAt:   "2026-12-15T09:12:00.000Z",
        verifiedSeconds: 720,
        frameCount: 24,
        intervalSeconds: 30,
        clockDriftSeconds: 0,
      });
    expect(s29.status).toBe(201);
    expect(s29.body.summary.todayVerifiedSeconds).toBe(1740);
    expect(s29.body.summary.goalMet).toBe(false);
    expect(s29.body.summary.currentStreak).toBe(0);

    // + 1 min = 60s -> total 1800s (30 min) -> MET
    const s30 = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_3,
        startedAt: "2026-12-15T10:00:00.000Z",
        endedAt:   "2026-12-15T10:01:00.000Z",
        verifiedSeconds: 60,
        frameCount: 2,
        intervalSeconds: 30,
        clockDriftSeconds: 0,
      });
    expect(s30.status).toBe(201);
    expect(s30.body.summary.todayVerifiedSeconds).toBe(1800);
    expect(s30.body.summary.goalMet).toBe(true);
    expect(s30.body.summary.currentStreak).toBe(1);
  });

  it("session crossing IST midnight belongs to its START date", async () => {
    // Now = 2026-12-15 00:30 IST = 2026-12-14T19:00:00.000Z
    setServerClockForTesting(() => new Date("2026-12-14T19:00:00.000Z"));
    const res = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_4,
        // 2026-12-14 23:45 IST -> 2026-12-15 00:20 IST (35 min)
        startedAt: "2026-12-14T18:15:00.000Z",
        endedAt:   "2026-12-14T18:50:00.000Z",
        verifiedSeconds: 2100,
        frameCount: 70,
        intervalSeconds: 30,
        clockDriftSeconds: 0,
      });

    expect(res.status).toBe(201);
    expect(res.body.session.day_ist).toBe("2026-12-14");
    expect(res.body.summary.todayVerifiedSeconds).toBe(0);
    expect(res.body.summary.currentStreak).toBe(1);
  });

  it("Study grace days (3/month) and 3-day badge are completely separate from Gym", async () => {
    // Gym: Dec 01..05 done/grace pattern consuming all 3 gym grace days
    state.setCheckinRows([
      makeGymCheckin("2026-12-01"),
      // miss 02, 03, 04 -> 3 gym grace used
      makeGymCheckin("2026-12-05"),
    ]);

    // Study: Dec 12, Dec 14, Dec 15 done (Dec 13 Sun missed -> 1 study grace used since off_weekdays = [])
    state.setStudyRows([
      {
        id: UUID_1,
        userId: state.MOCK_USER.id,
        startedAt: new Date("2026-12-12T10:00:00.000Z"),
        endedAt:   new Date("2026-12-12T10:30:00.000Z"),
        dayIst: "2026-12-12",
        verifiedSeconds: 1800,
        frameCount: 60,
        intervalSeconds: 30,
        flags: {},
        createdAt: new Date("2026-12-12T10:30:00.000Z"),
      },
      {
        id: UUID_2,
        userId: state.MOCK_USER.id,
        startedAt: new Date("2026-12-14T10:00:00.000Z"),
        endedAt:   new Date("2026-12-14T10:30:00.000Z"),
        dayIst: "2026-12-14",
        verifiedSeconds: 1800,
        frameCount: 60,
        intervalSeconds: 30,
        flags: {},
        createdAt: new Date("2026-12-14T10:30:00.000Z"),
      },
    ]);

    // Add 3rd Study day (Dec 15) -> hits 3-day streak and awards Study badge [3]
    const postRes = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_3,
        startedAt: "2026-12-15T11:30:00.000Z",
        endedAt:   "2026-12-15T12:00:00.000Z",
        verifiedSeconds: 1800,
        frameCount: 60,
        intervalSeconds: 30,
        clockDriftSeconds: 0,
      });

    expect(postRes.status).toBe(201);
    expect(postRes.body.summary.currentStreak).toBe(3);
    expect(postRes.body.summary.graceUsedThisMonth).toBe(1); // Dec 13 Sunday counts as missed/grace for Study!
    expect(postRes.body.summary.graceRemainingThisMonth).toBe(2);
    expect(postRes.body.newBadges).toEqual([3]);

    // Badge belongs to Study habit ONLY — zero Gym badges created
    const badges = state.getBadgeRows();
    expect(badges).toHaveLength(1);
    expect(badges[0]?.habitId).not.toBe(state.GYM_HABIT.id);

    // Recent sessions endpoint lists newest first with exact snake_case fields
    const listRes = await request(app)
      .get("/api/v1/study/sessions?limit=30")
      .set("Authorization", authHeader());
    expect(listRes.status).toBe(200);
    expect(listRes.body.sessions.map((s: { id: string }) => s.id)).toEqual([UUID_3, UUID_2, UUID_1]);
    expect(listRes.body.sessions[0]).toMatchObject({
      day_ist: "2026-12-15",
      verified_seconds: 1800,
      frame_count: 60,
      flags: {},
    });

    // Confirm Gym summary grace count is completely unaffected by Study
    const gymSum = await request(app)
      .get("/api/v1/habits/gym/summary")
      .set("Authorization", authHeader());
    expect(gymSum.status).toBe(200);
    expect(gymSum.body.graceUsedThisMonth).toBe(3);
    expect(gymSum.body.graceRemainingThisMonth).toBe(0);
  });

  it("gym summary output is byte-for-byte unchanged on a fixed fixture", async () => {
    state.setCheckinRows([
      makeGymCheckin("2026-12-14"),
      makeGymCheckin("2026-12-15"),
    ]);

    const res = await request(app)
      .get("/api/v1/habits/gym/summary")
      .set("Authorization", authHeader());

    expect(res.status).toBe(200);
    const expected = {
      currentStreak: 2,
      bestStreak: 2,
      totalCheckins: 2,
      checkedInToday: true,
      todayIsRestDay: false,
      nextMilestone: { target: 3, daysToGo: 1 },
      justReachedMilestone: null,
      forgivenDates: [],
      graceUsedThisMonth: 0,
      graceRemainingThisMonth: 3,
      graceAllowance: 3,
      todayMissOutcome: null,
      todayStatus: "completed",
      startedAt: "2026-12-15T06:00:00.000Z",
      canCompleteAt: "2026-12-15T06:20:00.000Z",
      minStayMinutes: 20,
      hasLocation: true,
      week: [
        { date: "2026-12-14", weekdayLabel: "Mon", status: "done" },
        { date: "2026-12-15", weekdayLabel: "Tue", status: "done" },
        { date: "2026-12-16", weekdayLabel: "Wed", status: "upcoming" },
        { date: "2026-12-17", weekdayLabel: "Thu", status: "upcoming" },
        { date: "2026-12-18", weekdayLabel: "Fri", status: "upcoming" },
        { date: "2026-12-19", weekdayLabel: "Sat", status: "upcoming" },
        { date: "2026-12-20", weekdayLabel: "Sun", status: "rest" },
      ],
    };
    expect(JSON.stringify(res.body)).toBe(JSON.stringify(expected));

    // Confirm study POST returning 400 on bad payload also does not alter gym
    const badRes = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_5,
        startedAt: "2026-12-15T11:30:00.000Z",
        endedAt:   "2026-12-15T11:00:00.000Z",
        verifiedSeconds: 1800,
        frameCount: 60,
        intervalSeconds: 30,
        clockDriftSeconds: 0,
      });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe("BAD_TIMES");

    // And study GET /summary works cleanly on empty user
    const sumRes = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.goalSeconds).toBe(1800);
    expect(sumRes.body.todayVerifiedSeconds).toBe(0);
    expect(sumRes.body.goalMet).toBe(false);
    expect(UUID_6).toBeTruthy();
  });
});
