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
  plannedSeconds:  number | null;
  flags:           Record<string, boolean>;
  createdAt:       Date;
}

interface MockGoalChangeRow {
  userId:        string;
  effectiveFrom: string;
  minutes:       number;
  createdAt:     Date;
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
  let goalRows: MockGoalChangeRow[] = [];
  let checkinRows: MockCheckinRow[] = [];
  let badgeRows: MockBadgeRow[] = [];

  return {
    MOCK_USER,
    GYM_HABIT,
    getHabitRows: () => habitRows,
    setHabitRows: (rows: MockHabitRow[]) => { habitRows = [...rows]; },
    getStudyRows: () => studyRows,
    setStudyRows: (rows: MockStudyRow[]) => { studyRows = [...rows]; },
    getGoalRows: () => goalRows,
    setGoalRows: (rows: MockGoalChangeRow[]) => { goalRows = [...rows]; },
    getCheckinRows: () => checkinRows,
    setCheckinRows: (rows: MockCheckinRow[]) => { checkinRows = [...rows]; },
    getBadgeRows: () => badgeRows,
    setBadgeRows: (rows: MockBadgeRow[]) => { badgeRows = [...rows]; },
  };
});

// ─── Drizzle-aware in-memory DB mock ─────────────────────────────────────────

vi.mock("../src/db/client", async () => {
  const { badges, checkins, habits, studyGoalChanges, studySessions, users } = await import("../src/db/schema");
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
              if (table === studyGoalChanges) return [...state.getGoalRows()];
              if (table === checkins) return filterCheckins(cond);
              if (table === badges) return [...state.getBadgeRows()];
              return [];
            };

            const p = Promise.resolve().then(resolveRows);
            return Object.assign(p, {
              orderBy: vi.fn((orderArg?: unknown) => {
                const ordered = Promise.resolve().then(() => {
                  const rows = resolveRows();
                  if (table === studyGoalChanges) {
                    return (rows as MockGoalChangeRow[]).sort((a, b) =>
                      a.effectiveFrom.localeCompare(b.effectiveFrom),
                    );
                  }
                  if (table === studySessions) {
                    const orderSql = orderArg ? dialect.sqlToQuery(orderArg as never).sql : "";
                    if (orderSql.includes('"day_ist"')) {
                      return (rows as MockStudyRow[]).sort((a, b) =>
                        a.dayIst.localeCompare(b.dayIst),
                      );
                    }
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

          if (table === studyGoalChanges) {
            const v = vals as Omit<MockGoalChangeRow, "createdAt">;
            const upsertFn = () => {
              const rows = [...state.getGoalRows()];
              const idx = rows.findIndex(
                (r) => r.userId === v.userId && r.effectiveFrom === v.effectiveFrom,
              );
              const nextRow: MockGoalChangeRow = {
                userId:        v.userId,
                effectiveFrom: v.effectiveFrom,
                minutes:       v.minutes,
                createdAt:     idx >= 0 ? rows[idx]!.createdAt : new Date(),
              };
              if (idx >= 0) {
                rows[idx] = nextRow;
              } else {
                rows.push(nextRow);
              }
              state.setGoalRows(rows);
              return [nextRow];
            };
            return {
              onConflictDoUpdate: vi.fn(() => ({
                returning: vi.fn(async () => upsertFn()),
              })),
              returning: vi.fn(async () => upsertFn()),
            };
          }

          if (table === studySessions) {
            const v = vals as Omit<MockStudyRow, "createdAt" | "plannedSeconds"> & {
              plannedSeconds?: number | null;
            };
            const dup = state.getStudyRows().some((r) => r.id === v.id);
            if (dup) {
              const dupErr = Object.assign(new Error("duplicate key"), { code: "23505" });
              return { returning: vi.fn(async () => { throw dupErr; }) };
            }
            const created: MockStudyRow = {
              ...v,
              plannedSeconds: v.plannedSeconds ?? null,
              flags:          { ...(v.flags ?? {}) },
              createdAt:      new Date(),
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

  it("accepts intervalSeconds 60 with MIN_FRAME_RATIO computed at 60s and rejects 45", () => {
    const base = {
      startedAt:         new Date(nowMs - 30 * 60_000).toISOString(),
      endedAt:           new Date(nowMs).toISOString(),
      verifiedSeconds:   1800,
      clockDriftSeconds: 0,
    };

    const bad45 = validateStudySession({ ...base, intervalSeconds: 45, frameCount: 40 }, nowMs);
    expect(bad45.ok).toBe(false);
    if (!bad45.ok) expect(bad45.code).toBe("BAD_NUMBERS");

    // 30 min at 60s interval = 30 expected frames; 0.6 * 30 = 18
    const low = validateStudySession({ ...base, intervalSeconds: 60, frameCount: 17 }, nowMs);
    expect(low.ok).toBe(true);
    if (low.ok) {
      expect(low.value.verifiedSeconds).toBe(1020);
      expect(low.value.flags).toEqual({ lowFrames: true });
    }

    const ok = validateStudySession({ ...base, intervalSeconds: 60, frameCount: 18 }, nowMs);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.verifiedSeconds).toBe(1080);
      expect(ok.value.flags).toEqual({});
    }
  });

  it("stores valid plannedSeconds (300..18000) and ignores out-of-range or invalid values", () => {
    const base = {
      startedAt:         new Date(nowMs - 30 * 60_000).toISOString(),
      endedAt:           new Date(nowMs).toISOString(),
      verifiedSeconds:   1800,
      frameCount:        30,
      intervalSeconds:   60,
      clockDriftSeconds: 0,
    };

    const valid = validateStudySession({ ...base, plannedSeconds: 3600 }, nowMs);
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.value.plannedSeconds).toBe(3600);

    for (const invalid of [299, 18001, 3600.5, "3600", null, undefined]) {
      const r = validateStudySession({ ...base, plannedSeconds: invalid }, nowMs);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value.plannedSeconds).toBeNull();
    }
  });
});

function legacyGoal(): MockGoalChangeRow {
  return {
    userId:        state.MOCK_USER.id,
    effectiveFrom: "2000-01-01",
    minutes:       30,
    createdAt:     new Date("2026-01-01T00:00:00.000Z"),
  };
}

function makeStudyRow(
  id: string,
  dayIst: string,
  verifiedSeconds: number,
  intervalSeconds = 30,
  plannedSeconds: number | null = null,
): MockStudyRow {
  const startedAt = new Date(`${dayIst}T10:00:00.000Z`);
  const endedAt = new Date(startedAt.getTime() + verifiedSeconds * 1000);
  return {
    id,
    userId:          state.MOCK_USER.id,
    startedAt,
    endedAt,
    dayIst,
    verifiedSeconds,
    frameCount:      Math.floor(verifiedSeconds / intervalSeconds),
    intervalSeconds,
    plannedSeconds,
    flags:           {},
    createdAt:       endedAt,
  };
}

describe("Study mode endpoints & Gym parity", () => {
  beforeEach(() => {
    state.setHabitRows([state.GYM_HABIT]);
    state.setStudyRows([]);
    state.setGoalRows([]);
    state.setCheckinRows([]);
    state.setBadgeRows([]);
    // 2026-12-15 Tue 18:00 IST
    setServerClockForTesting(() => new Date("2026-12-15T12:30:00.000Z"));
  });

  afterEach(() => {
    setServerClockForTesting(null);
  });

  it("duplicate POST with same id is idempotent and returns 200 without duplicating", async () => {
    state.setGoalRows([legacyGoal()]);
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

  it("two sessions in one day sum toward legacy 30-min goal (29 min does not count, 30 min does)", async () => {
    state.setGoalRows([legacyGoal()]);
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
    state.setGoalRows([legacyGoal()]);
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
    // New-user default 120-min goal applies to Study here
    state.setCheckinRows([
      makeGymCheckin("2026-12-01"),
      // miss 02, 03, 04 -> 3 gym grace used
      makeGymCheckin("2026-12-05"),
    ]);

    // Study: Dec 12, Dec 14 done (120 min each), Dec 13 Sun missed -> 1 study grace used
    state.setStudyRows([
      makeStudyRow(UUID_1, "2026-12-12", 7200, 60, 7200),
      makeStudyRow(UUID_2, "2026-12-14", 7200, 60, 7200),
    ]);

    // Add 3rd Study day (Dec 15, 120 min at interval 60) -> hits 3-day streak and awards Study badge [3]
    const postRes = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_3,
        startedAt: "2026-12-15T10:00:00.000Z",
        endedAt:   "2026-12-15T12:00:00.000Z",
        verifiedSeconds: 7200,
        frameCount: 120,
        intervalSeconds: 60,
        plannedSeconds: 7200,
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

    // Recent sessions endpoint lists newest first with exact snake_case fields incl. planned_seconds
    const listRes = await request(app)
      .get("/api/v1/study/sessions?limit=30")
      .set("Authorization", authHeader());
    expect(listRes.status).toBe(200);
    expect(listRes.body.sessions.map((s: { id: string }) => s.id)).toEqual([UUID_3, UUID_2, UUID_1]);
    expect(listRes.body.sessions[0]).toMatchObject({
      day_ist: "2026-12-15",
      verified_seconds: 7200,
      frame_count: 120,
      interval_seconds: 60,
      planned_seconds: 7200,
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
      offlineSyncMaxHours: 24,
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

    // New user defaults to 120-minute goal (7200s)
    const sumRes = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(sumRes.status).toBe(200);
    expect(sumRes.body.goalMinutes).toBe(120);
    expect(sumRes.body.goalSeconds).toBe(7200);
    expect(sumRes.body.todayGoalSeconds).toBe(7200);
    expect(sumRes.body.remainingSeconds).toBe(7200);
    expect(sumRes.body.sessionsToday).toBe(0);
    expect(sumRes.body.pendingGoal).toBeNull();
    expect(sumRes.body.todayVerifiedSeconds).toBe(0);
    expect(sumRes.body.goalMet).toBe(false);
  });
});

describe("Study upgrade B1 — per-user goals, plannedSeconds, and history", () => {
  beforeEach(() => {
    state.setHabitRows([state.GYM_HABIT]);
    state.setStudyRows([]);
    state.setGoalRows([]);
    state.setCheckinRows([]);
    state.setBadgeRows([]);
    // 2026-12-15 Tue 18:00 IST
    setServerClockForTesting(() => new Date("2026-12-15T12:30:00.000Z"));
  });

  afterEach(() => {
    setServerClockForTesting(null);
  });

  it("PUT /study/goal applies from tomorrow IST only and two changes in one day let last win", async () => {
    const first = await request(app)
      .put("/api/v1/study/goal")
      .set("Authorization", authHeader())
      .send({ minutes: 90 });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      currentGoalMinutes: 120,
      pendingGoal: { minutes: 90, effectiveFrom: "2026-12-16" },
    });

    const second = await request(app)
      .put("/api/v1/study/goal")
      .set("Authorization", authHeader())
      .send({ minutes: 60 });
    expect(second.status).toBe(200);
    expect(second.body).toEqual({
      currentGoalMinutes: 120,
      pendingGoal: { minutes: 60, effectiveFrom: "2026-12-16" },
    });
    expect(state.getGoalRows()).toHaveLength(1);

    const summaryToday = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(summaryToday.body.goalMinutes).toBe(120);
    expect(summaryToday.body.pendingGoal).toEqual({ minutes: 60, effectiveFrom: "2026-12-16" });

    // Advance clock to tomorrow (2026-12-16 09:00 IST)
    setServerClockForTesting(() => new Date("2026-12-16T03:30:00.000Z"));
    const summaryTomorrow = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(summaryTomorrow.body.goalMinutes).toBe(60);
    expect(summaryTomorrow.body.todayGoalSeconds).toBe(3600);
    expect(summaryTomorrow.body.pendingGoal).toBeNull();
  });

  it("PUT /study/goal rejects 20, 50, 305, and text with 400 INVALID_GOAL", async () => {
    for (const bad of [20, 50, 305, "120"]) {
      const res = await request(app)
        .put("/api/v1/study/goal")
        .set("Authorization", authHeader())
        .send({ minutes: bad });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_GOAL");
    }
  });

  it("old days keep their old goal (40-min day counts under legacy 30-min, not under 120-min)", async () => {
    state.setStudyRows([makeStudyRow(UUID_1, "2026-12-14", 40 * 60)]);

    // Under default 120-min goal: NOT counted
    const defRes = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(defRes.body.currentStreak).toBe(0);

    // Under legacy backfill (effectiveFrom 2000-01-01, minutes 30) + later 120-min change on Dec 15:
    // Dec 14 still uses 30-min goal -> streak is 1!
    state.setGoalRows([
      legacyGoal(),
      {
        userId:        state.MOCK_USER.id,
        effectiveFrom: "2026-12-15",
        minutes:       120,
        createdAt:     new Date("2026-12-14T10:00:00.000Z"),
      },
    ]);
    const backfilledRes = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(backfilledRes.body.goalMinutes).toBe(120);
    expect(backfilledRes.body.currentStreak).toBe(1);
  });

  it("legacy backfill keeps an existing multi-day 30-min streak identical", async () => {
    state.setGoalRows([legacyGoal()]);
    state.setStudyRows([
      makeStudyRow(UUID_1, "2026-12-12", 1800),
      makeStudyRow(UUID_2, "2026-12-13", 1800),
      makeStudyRow(UUID_3, "2026-12-14", 1800),
      makeStudyRow(UUID_4, "2026-12-15", 1800),
    ]);

    const res = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(res.status).toBe(200);
    expect(res.body.goalMinutes).toBe(30);
    expect(res.body.currentStreak).toBe(4);
    expect(res.body.bestStreak).toBe(4);
    expect(res.body.goalMet).toBe(true);
    expect(res.body.remainingSeconds).toBe(0);
  });

  it("two sessions of 70 and 50 minutes meet default 120-min goal; 119 minutes does not count", async () => {
    // 70 min = 4200s
    await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_1,
        startedAt: "2026-12-15T06:00:00.000Z",
        endedAt:   "2026-12-15T07:10:00.000Z",
        verifiedSeconds: 4200,
        frameCount: 70,
        intervalSeconds: 60,
        plannedSeconds: 4200,
        clockDriftSeconds: 0,
      });

    // + 49 min = 2940s -> 119 min total (7140s) -> NOT met
    const s119 = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_2,
        startedAt: "2026-12-15T08:00:00.000Z",
        endedAt:   "2026-12-15T08:49:00.000Z",
        verifiedSeconds: 2940,
        frameCount: 49,
        intervalSeconds: 60,
        plannedSeconds: 120, // below 300 -> ignored, stored as null
        clockDriftSeconds: 0,
      });
    expect(s119.status).toBe(201);
    expect(s119.body.session.planned_seconds).toBeNull();
    expect(s119.body.summary.todayVerifiedSeconds).toBe(7140);
    expect(s119.body.summary.remainingSeconds).toBe(60);
    expect(s119.body.summary.sessionsToday).toBe(2);
    expect(s119.body.summary.goalMet).toBe(false);
    expect(s119.body.summary.currentStreak).toBe(0);

    // + 1 min = 60s -> 120 min total (7200s) -> MET
    const s120 = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_3,
        startedAt: "2026-12-15T09:00:00.000Z",
        endedAt:   "2026-12-15T09:01:00.000Z",
        verifiedSeconds: 60,
        frameCount: 1,
        intervalSeconds: 60,
        clockDriftSeconds: 0,
      });
    expect(s120.status).toBe(201);
    expect(s120.body.summary.todayVerifiedSeconds).toBe(7200);
    expect(s120.body.summary.remainingSeconds).toBe(0);
    expect(s120.body.summary.sessionsToday).toBe(3);
    expect(s120.body.summary.goalMet).toBe(true);
    expect(s120.body.summary.currentStreak).toBe(1);
  });

  it("POST /study/sessions accepts intervalSeconds 60 and rejects 45", async () => {
    const bad = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_5,
        startedAt: "2026-12-15T10:00:00.000Z",
        endedAt:   "2026-12-15T10:30:00.000Z",
        verifiedSeconds: 1800,
        frameCount: 40,
        intervalSeconds: 45,
        clockDriftSeconds: 0,
      });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("BAD_NUMBERS");

    const good = await request(app)
      .post("/api/v1/study/sessions")
      .set("Authorization", authHeader())
      .send({
        id: UUID_6,
        startedAt: "2026-12-15T10:00:00.000Z",
        endedAt:   "2026-12-15T10:30:00.000Z",
        verifiedSeconds: 1800,
        frameCount: 30,
        intervalSeconds: 60,
        plannedSeconds: 1800,
        clockDriftSeconds: 0,
      });
    expect(good.status).toBe(201);
    expect(good.body.session.interval_seconds).toBe(60);
    expect(good.body.session.planned_seconds).toBe(1800);
  });

  it("GET /study/history validates month, tracks todayPending, has no rest days, and agrees with summary streak", async () => {
    // Seed history spanning Nov 2026 and Dec 2026 with a goal change on Dec 10 (30 -> 120)
    state.setGoalRows([
      legacyGoal(),
      {
        userId:        state.MOCK_USER.id,
        effectiveFrom: "2026-12-10",
        minutes:       120,
        createdAt:     new Date("2026-12-09T10:00:00.000Z"),
      },
    ]);
    state.setStudyRows([
      makeStudyRow(UUID_1, "2026-11-30", 1800), // done under 30m (starts streak across month boundary)
      // Dec 01..03 missed -> grace #1..#3 (all 3 Dec grace days used)
      // Dec 04..07 missed -> reset + missed
      makeStudyRow(UUID_2, "2026-12-08", 2400), // done under 30m (40m)
      // Dec 09 missed -> missed (no Dec grace left)
      makeStudyRow(UUID_3, "2026-12-10", 7200), // done under 120m
      // Dec 11 missed -> missed
      makeStudyRow(UUID_4, "2026-12-12", 7500), // done under 120m (longest)
      // Dec 13 (Sun) missed -> missed (no rest day in Study)
      makeStudyRow(UUID_5, "2026-12-14", 7200), // done under 120m
      // Dec 15 is today and pending (not missed!)
    ]);

    const invalid = await request(app)
      .get("/api/v1/study/history?month=2026-13")
      .set("Authorization", authHeader());
    expect(invalid.status).toBe(400);
    expect(invalid.body).toEqual({ error: "INVALID_MONTH" });

    const beforeFirst = await request(app)
      .get("/api/v1/study/history?month=2026-10")
      .set("Authorization", authHeader());
    expect(beforeFirst.status).toBe(400);
    expect(beforeFirst.body).toEqual({
      error: "MONTH_OUT_OF_RANGE",
      firstMonth: "2026-11",
      currentMonth: "2026-12",
    });

    const pastRes = await request(app)
      .get("/api/v1/study/history?month=2026-11")
      .set("Authorization", authHeader());
    expect(pastRes.status).toBe(200);
    expect(pastRes.headers["cache-control"]).toBe("private, max-age=60");

    const curRes = await request(app)
      .get("/api/v1/study/history?month=2026-12")
      .set("Authorization", authHeader());
    expect(curRes.status).toBe(200);
    expect(curRes.headers["cache-control"]).toBe("no-store");
    expect(curRes.body.todayPending).toBe(true);
    expect(curRes.body.days.some((d: { status: string }) => d.status === "rest")).toBe(false);

    const dec08 = curRes.body.days.find((d: { date: string }) => d.date === "2026-12-08");
    const dec10 = curRes.body.days.find((d: { date: string }) => d.date === "2026-12-10");
    const dec15 = curRes.body.days.find((d: { date: string }) => d.date === "2026-12-15");
    expect(dec08).toEqual({ date: "2026-12-08", status: "done", verifiedSeconds: 2400, goalSeconds: 1800 });
    expect(dec10).toEqual({ date: "2026-12-10", status: "done", verifiedSeconds: 7200, goalSeconds: 7200 });
    expect(dec15).toEqual({ date: "2026-12-15", status: "none", verifiedSeconds: 0, goalSeconds: 7200 });

    // Confirm history stats and streak agree with /study/summary
    const sumRes = await request(app)
      .get("/api/v1/study/summary")
      .set("Authorization", authHeader());
    expect(sumRes.status).toBe(200);
    expect(curRes.body.stats.longestSessionSeconds).toBe(7500);
    expect(curRes.body.stats.totalSeconds).toBe(2400 + 7200 + 7500 + 7200);
    expect(curRes.body.stats.done).toBe(4);
    expect(curRes.body.stats.grace).toBe(3); // Dec 01..03
    expect(curRes.body.stats.missed).toBe(7); // Dec 04..07, Dec 09, Dec 11, Dec 13
    expect(curRes.body.stats.bestRunInMonth).toBe(3); // Dec 01..03 grace run
    const dec01 = curRes.body.days.find((d: { date: string }) => d.date === "2026-12-01");
    const dec09 = curRes.body.days.find((d: { date: string }) => d.date === "2026-12-09");
    expect(dec01?.status).toBe("grace");
    expect(dec09?.status).toBe("missed");

    // Trailing consecutive done+grace days before pending today equal currentStreak
    const daysUpToYesterday = curRes.body.days.filter((d: { date: string }) => d.date < "2026-12-15");
    let trailingDone = 0;
    for (let i = daysUpToYesterday.length - 1; i >= 0; i--) {
      const st = daysUpToYesterday[i]!.status;
      if (st === "done") trailingDone += 1;
      else if (st === "grace") continue;
      else break;
    }
    expect(trailingDone).toBe(sumRes.body.currentStreak);
  });
});
