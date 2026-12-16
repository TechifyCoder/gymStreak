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

  let checkinRows: Array<{ checkinDate: string; checkedAt: Date }> = [];
  let todayMock = "2026-12-15";

  return {
    MOCK_USER,
    MOCK_HABIT,
    getCheckinRows: () => checkinRows,
    setCheckinRows: (rows: Array<{ checkinDate: string; checkedAt: Date }>) => {
      checkinRows = [...rows];
    },
    getTodayMock: () => todayMock,
    setTodayMock: (d: string) => { todayMock = d; },
  };
});

// ─── Mock: date ───────────────────────────────────────────────────────────────

vi.mock("../src/lib/date", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/date")>("../src/lib/date");
  return {
    ...actual,
    todayInKolkata: () => state.getTodayMock(),
  };
});

// ─── Mock: DB client ──────────────────────────────────────────────────────────

vi.mock("../src/db/client", async () => {
  const { checkins, habits, users } = await import("../src/db/schema");

  return {
    pool: {
      query: vi.fn(),
      on:    vi.fn(),
      end:   vi.fn().mockResolvedValue(undefined),
    },
    db: {
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => ({
          where: vi.fn(() => {
            const resolveRows = () => {
              if (table === users) return [state.MOCK_USER];
              if (table === habits) return [state.MOCK_HABIT];
              if (table === checkins) {
                return [...state.getCheckinRows()].sort((a, b) =>
                  a.checkinDate.localeCompare(b.checkinDate),
                );
              }
              return [];
            };

            const basePromise = Promise.resolve().then(resolveRows);
            return Object.assign(basePromise, {
              orderBy: vi.fn(() => Promise.resolve().then(resolveRows)),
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
import { computeStats, minutesAfterMidnightIST } from "../src/stats/computeStats";

function authHeader(): string {
  return `Bearer ${signJwt({ sub: state.MOCK_USER.id })}`;
}

function makeCheckin(date: string, hhUtc = "01", mmUtc = "30") {
  return {
    date,
    checkedInAt: `${date}T${hhUtc}:${mmUtc}:00.000Z`,
  };
}

describe("computeStats", () => {
  it("new user with 3 days of data: percent null, hasEnoughData false, bestWeekday null", () => {
    const r = computeStats({
      checkins: [
        makeCheckin("2026-12-13"), // Sun (or assume Mon..Wed)
        makeCheckin("2026-12-14"),
        makeCheckin("2026-12-15"),
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
      graceAllowance: 3,
    });
    expect(r.totalCheckins).toBe(3);
    expect(r.consistency30.percent).toBeNull();
    expect(r.hasEnoughData).toBe(false);
    expect(r.bestWeekday).toBeNull();
    expect(r.avgCheckinMinutes).toBe(420); // 07:00 IST
  });

  it("returns avgCheckinMinutes null when fewer than 3 check-ins in last 30 days", () => {
    const r = computeStats({
      checkins: [makeCheckin("2026-12-14"), makeCheckin("2026-12-15")],
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });
    expect(r.avgCheckinMinutes).toBeNull();
  });

  it("exactly 7 days since first check-in sets hasEnoughData true and computes percent", () => {
    // Tue Dec 8 .. Mon Dec 14 (6 scheduled Mon-Sat days + Sun Dec 13 rest) + Tue Dec 15 today done = 7 scheduled
    const r = computeStats({
      checkins: [
        makeCheckin("2026-12-09"),
        makeCheckin("2026-12-10"),
        makeCheckin("2026-12-11"),
        makeCheckin("2026-12-12"),
        makeCheckin("2026-12-14"),
        makeCheckin("2026-12-15"),
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
      graceAllowance: 3,
    });
    expect(r.hasEnoughData).toBe(true);
    expect(r.consistency30.scheduled).toBe(6); // Dec 9..12, 14, 15 (Sun 13 rest) -> < 7
    expect(r.consistency30.percent).toBeNull();

    // Starting Dec 8 (7 non-rest days through Dec 15, excluding Sun Dec 13)
    const r7 = computeStats({
      checkins: [
        makeCheckin("2026-12-08"),
        makeCheckin("2026-12-09"),
        makeCheckin("2026-12-10"),
        makeCheckin("2026-12-11"),
        makeCheckin("2026-12-12"),
        makeCheckin("2026-12-14"),
        makeCheckin("2026-12-15"),
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
      graceAllowance: 3,
    });
    expect(r7.hasEnoughData).toBe(true);
    expect(r7.consistency30).toEqual({ done: 7, scheduled: 7, percent: 100 });
    expect(r7.bestWeekday).toEqual({ weekday: 2, count: 2 }); // Tue twice (Dec 8 & Dec 15)
  });

  it("handles today pending vs done and excludes Sunday from scheduled", () => {
    // Mon Dec 7..Sat Dec 12 all checked in, Sun Dec 13 rest, Mon Dec 14 checked in.
    // Tue Dec 15 pending!
    const base = [
      makeCheckin("2026-12-07"),
      makeCheckin("2026-12-08"),
      makeCheckin("2026-12-09"),
      makeCheckin("2026-12-10"),
      makeCheckin("2026-12-11"),
      makeCheckin("2026-12-12"),
      makeCheckin("2026-12-14"),
    ];

    const pending = computeStats({
      checkins: base,
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });
    // Consistency ends yesterday (Dec 14): 7 non-rest days (Sun 13 excluded)
    expect(pending.consistency30).toEqual({ done: 7, scheduled: 7, percent: 100 });
    // This week: Mon 14 only (pending Tue 15 excluded)
    expect(pending.thisWeek).toEqual({ done: 1, scheduled: 1 });
    // Last week: Mon 7..Sat 12 (Sun 13 excluded)
    expect(pending.lastWeek).toEqual({ done: 6, scheduled: 6 });

    const doneToday = computeStats({
      checkins: [...base, makeCheckin("2026-12-15")],
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });
    expect(doneToday.consistency30).toEqual({ done: 8, scheduled: 8, percent: 100 });
    expect(doneToday.thisWeek).toEqual({ done: 2, scheduled: 2 });
  });

  it("counts grace days as done in consistency30 and week stats", () => {
    // Mon Dec 7 done, Tue Dec 8 missed (grace), Wed Dec 9..Sat Dec 12 done, Sun 13 rest, Mon Dec 14 done
    const r = computeStats({
      checkins: [
        makeCheckin("2026-12-07"),
        // miss Dec 8 -> grace
        makeCheckin("2026-12-09"),
        makeCheckin("2026-12-10"),
        makeCheckin("2026-12-11"),
        makeCheckin("2026-12-12"),
        makeCheckin("2026-12-14"),
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
      graceAllowance: 3,
    });
    expect(r.lastWeek).toEqual({ done: 6, scheduled: 6 }); // 5 done + 1 grace
    expect(r.consistency30).toEqual({ done: 7, scheduled: 7, percent: 100 });
    expect(r.currentStreak).toBe(6); // grace does not add to streak
  });

  it("handles week boundary on Monday (today pending -> thisWeek 0/0, lastWeek full)", () => {
    const r = computeStats({
      checkins: [
        makeCheckin("2026-12-07"), // Mon
        makeCheckin("2026-12-08"),
        makeCheckin("2026-12-09"),
        makeCheckin("2026-12-10"),
        makeCheckin("2026-12-11"),
        makeCheckin("2026-12-12"), // Sat
      ],
      offWeekdays: [0],
      todayIST: "2026-12-14", // Monday, not checked in yet
    });
    expect(r.thisWeek).toEqual({ done: 0, scheduled: 0 });
    expect(r.lastWeek).toEqual({ done: 6, scheduled: 6 });
  });

  it("handles month boundary at IST midnight and February leap year", () => {
    // 2024-02-29T18:30:00Z = 2024-03-01 00:00 IST
    expect(minutesAfterMidnightIST("2024-02-29T18:30:00.000Z")).toBe(0);
    // 2024-02-29T18:20:00Z = 2024-02-29 23:50 IST
    expect(minutesAfterMidnightIST("2024-02-29T18:20:00.000Z")).toBe(1430);

    const r = computeStats({
      checkins: [
        { date: "2024-02-29", checkedInAt: "2024-02-29T18:20:00.000Z" }, // 23:50 IST
        { date: "2024-03-01", checkedInAt: "2024-02-29T18:40:00.000Z" }, // 00:10 IST
        { date: "2024-03-02", checkedInAt: "2024-03-02T02:30:00.000Z" }, // 08:00 IST (480)
      ],
      offWeekdays: [0],
      todayIST: "2024-03-02",
    });

    // No wraparound: plain mean of (1430 + 10 + 480) / 3 = 640
    expect(r.avgCheckinMinutes).toBe(640);
    const feb = r.monthly.find((m) => m.month === "2024-02");
    expect(feb).toEqual({ month: "2024-02", done: 1, scheduled: 1 });
    const mar = r.monthly.find((m) => m.month === "2024-03");
    expect(mar).toEqual({ month: "2024-03", done: 2, scheduled: 2 });
  });

  it("bestWeekday tie breaks to earliest weekday in Monday-first order", () => {
    // 1 check-in on every weekday Mon..Sun (total 7) -> tie broken to Monday (1)
    const r = computeStats({
      checkins: [
        makeCheckin("2026-12-06"), // Sun (0)
        makeCheckin("2026-12-07"), // Mon (1)
        makeCheckin("2026-12-08"), // Tue (2)
        makeCheckin("2026-12-09"), // Wed (3)
        makeCheckin("2026-12-10"), // Thu (4)
        makeCheckin("2026-12-11"), // Fri (5)
        makeCheckin("2026-12-12"), // Sat (6)
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });
    expect(r.bestWeekday).toEqual({ weekday: 1, count: 1 });

    // Tie between Wed (3) and Sun (0) with 2 each -> Wed wins in Monday-first order
    const r2 = computeStats({
      checkins: [
        makeCheckin("2026-12-02"), // Wed
        makeCheckin("2026-12-06"), // Sun
        makeCheckin("2026-12-09"), // Wed
        makeCheckin("2026-12-13"), // Sun
        makeCheckin("2026-12-08"), // Tue
        makeCheckin("2026-12-10"), // Thu
        makeCheckin("2026-12-11"), // Fri
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });
    expect(r2.bestWeekday).toEqual({ weekday: 3, count: 2 });
  });

  it("timeBuckets separates 04:59 IST (night), 05:00 IST (morning), 11:00 (afternoon), 16:00 (evening), and 21:00 (night)", () => {
    // 2026-12-10 04:59 IST = 2026-12-09T23:29:00Z
    // 2026-12-11 05:00 IST = 2026-12-10T23:30:00Z
    // 2026-12-12 11:00 IST = 2026-12-12T05:30:00Z
    // 2026-12-13 16:00 IST = 2026-12-13T10:30:00Z
    // 2026-12-14 21:00 IST = 2026-12-14T15:30:00Z
    // 2026-09-01 (>90 days before 2026-12-15) excluded from timeBuckets, included in weekdayCounts
    const r = computeStats({
      checkins: [
        { date: "2026-12-10", checkedInAt: "2026-12-10T01:00:00.000Z", completedAt: "2026-12-09T23:29:00.000Z" }, // 04:59 IST -> night
        { date: "2026-12-11", checkedInAt: "2026-12-11T01:00:00.000Z", completedAt: "2026-12-10T23:30:00.000Z" }, // 05:00 IST -> morning
        { date: "2026-12-12", checkedInAt: "2026-12-12T05:30:00.000Z" }, // 11:00 IST -> afternoon
        { date: "2026-12-13", checkedInAt: "2026-12-13T10:30:00.000Z" }, // 16:00 IST -> evening
        { date: "2026-12-14", checkedInAt: "2026-12-14T15:30:00.000Z" }, // 21:00 IST -> night
        { date: "2026-09-01", checkedInAt: "2026-09-01T02:00:00.000Z" }, // Tue (>90d ago)
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });

    expect(r.timeBuckets).toEqual({
      morning:   1,
      afternoon: 1,
      evening:   1,
      night:     2,
    });
    // Mon=1 (Dec 14), Tue=1 (Sep 01), Wed=0, Thu=1 (Dec 10), Fri=1 (Dec 11), Sat=1 (Dec 12), Sun=1 (Dec 13)
    expect(r.weekdayCounts).toEqual([1, 1, 0, 1, 1, 1, 1]);
  });

  it("handles empty user returning zeros and exact array lengths", () => {
    const r = computeStats({
      checkins: [],
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });
    expect(r.weekdayCounts).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(r.timeBuckets).toEqual({ morning: 0, afternoon: 0, evening: 0, night: 0 });
    expect(r.last30).toHaveLength(30);
    expect(r.weeks.thisWeek).toHaveLength(7);
    expect(r.weeks.lastWeek).toHaveLength(7);
    expect(r.monthly).toHaveLength(6);
    expect(r.monthly.every((m) => m.done <= m.scheduled)).toBe(true);
  });

  it("guarantees monthly done <= scheduled even with Sunday rest-day check-in and checks weeks/last30", () => {
    // Sun Dec 13 checked in; Mon Dec 14 checked in; Tue Dec 15 today pending
    const r = computeStats({
      checkins: [
        makeCheckin("2026-12-13"), // Sun rest day
        makeCheckin("2026-12-14"), // Mon
      ],
      offWeekdays: [0],
      todayIST: "2026-12-15",
    });
    const dec = r.monthly.find((m) => m.month === "2026-12")!;
    expect(dec.done).toBe(2);
    expect(dec.scheduled).toBeGreaterThanOrEqual(dec.done);
    expect(r.last30).toHaveLength(30);
    expect(r.last30[29]).toEqual({ date: "2026-12-15", status: "none" });
    expect(r.last30[28]).toEqual({ date: "2026-12-14", status: "done" });
    expect(r.last30[27]).toEqual({ date: "2026-12-13", status: "done" });
    expect(r.weeks.thisWeek).toEqual(["done", "none", "none", "none", "none", "none", "none"]);
    expect(r.weeks.lastWeek).toEqual(["none", "none", "none", "none", "none", "none", "done"]);
  });

  it("handles month boundary in last30 and weeks arrays always have 7 items", () => {
    // Dec 01 2026 (Tue): last30 spans Nov 02 .. Dec 01
    const r = computeStats({
      checkins: [makeCheckin("2026-11-30"), makeCheckin("2026-12-01")],
      offWeekdays: [0],
      todayIST: "2026-12-01",
    });
    expect(r.last30).toHaveLength(30);
    expect(r.last30[0]?.date).toBe("2026-11-02");
    expect(r.last30[28]).toEqual({ date: "2026-11-30", status: "done" });
    expect(r.last30[29]).toEqual({ date: "2026-12-01", status: "done" });
    expect(r.weeks.thisWeek).toHaveLength(7);
    expect(r.weeks.lastWeek).toHaveLength(7);
    expect(r.weeks.thisWeek).toEqual(["done", "done", "none", "none", "none", "none", "none"]);
  });
});

describe("GET /api/v1/habits/gym/stats & history agreement", () => {
  beforeEach(() => {
    state.setTodayMock("2026-12-15");
    state.setCheckinRows([
      "2026-11-16", "2026-11-19", "2026-11-21",
      "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-30",
      "2026-12-02", "2026-12-04",
      "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11",
      "2026-12-14",
    ].map((d) => ({ checkinDate: d, checkedAt: new Date(`${d}T12:00:00.000Z`) })));
  });

  it("monthly done for current month and last30 statuses agree with GET /habits/gym/history", async () => {
    const [statsRes, historyRes] = await Promise.all([
      request(app).get("/api/v1/habits/gym/stats").set("Authorization", authHeader()),
      request(app).get("/api/v1/habits/gym/history?month=2026-12").set("Authorization", authHeader()),
    ]);

    expect(statsRes.status).toBe(200);
    expect(statsRes.headers["cache-control"]).toBe("private, max-age=60");
    expect(typeof statsRes.body.generatedAt).toBe("string");
    expect(statsRes.body.monthly).toHaveLength(6);
    expect(statsRes.body.weekdayCounts).toHaveLength(7);
    expect(statsRes.body.last30).toHaveLength(30);
    expect(statsRes.body.weeks.thisWeek).toHaveLength(7);
    expect(statsRes.body.weeks.lastWeek).toHaveLength(7);

    const decStats = statsRes.body.monthly.find((m: { month: string }) => m.month === "2026-12");
    expect(historyRes.status).toBe(200);
    expect(decStats.done).toBe(historyRes.body.stats.done);

    // Every overlapping December date in last30 must match GET /habits/gym/history verbatim
    const histMap = new Map<string, string>(
      historyRes.body.days.map((d: { date: string; status: string }) => [d.date, d.status]),
    );
    for (const point of statsRes.body.last30 as Array<{ date: string; status: string }>) {
      if (point.date.startsWith("2026-12-")) {
        expect(point.status).toBe(histMap.get(point.date));
      }
    }
  });
});
