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
  let monthEndFilter: string | null = null;

  return {
    MOCK_USER,
    MOCK_HABIT,
    getCheckinRows: () => checkinRows,
    setCheckinRows: (rows: Array<{ checkinDate: string; checkedAt: Date }>) => {
      checkinRows = [...rows];
    },
    getTodayMock: () => todayMock,
    setTodayMock: (d: string) => { todayMock = d; },
    getMonthEndFilter: () => monthEndFilter,
    setMonthEndFilter: (d: string | null) => { monthEndFilter = d; },
  };
});

function rowsFromDates(dates: string[]): Array<{ checkinDate: string; checkedAt: Date }> {
  return dates.map((d) => ({
    checkinDate: d,
    checkedAt:   new Date(`${d}T01:30:00.000Z`), // 07:00 IST
  }));
}

// ─── Mock: date (deterministic IST "today") ──────────────────────────────────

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
                const sorted = [...state.getCheckinRows()].sort((a, b) =>
                  a.checkinDate.localeCompare(b.checkinDate),
                );
                const cutoff = state.getMonthEndFilter();
                return cutoff ? sorted.filter((r) => r.checkinDate <= cutoff) : sorted;
              }
              return [];
            };

            const basePromise = Promise.resolve().then(resolveRows);
            return Object.assign(basePromise, {
              orderBy: vi.fn(() => {
                const ordered = Promise.resolve().then(resolveRows);
                return Object.assign(ordered, {
                  limit: vi.fn((n: number) =>
                    Promise.resolve().then(() => {
                      if (table === checkins) {
                        return [...state.getCheckinRows()]
                          .sort((a, b) => a.checkinDate.localeCompare(b.checkinDate))
                          .slice(0, n);
                      }
                      return resolveRows().slice(0, n);
                    }),
                  ),
                });
              }),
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
import { dateStringInKolkata } from "../src/lib/date";
import { computeStreak, getDayStatuses } from "../src/lib/streak";

function authHeader(): string {
  return `Bearer ${signJwt({ sub: state.MOCK_USER.id })}`;
}

describe("getDayStatuses & computeStreak agreement", () => {
  it("consecutive trailing done/grace days (skipping rest) match currentStreak", () => {
    // Fixed fixture: reset early in month, then 5 consecutive trailing "done" days across a Sunday
    const dates = [
      "2026-03-02", "2026-03-03", // Mon, Tue
      // Miss Wed 4, Thu 5, Fri 6, Sat 7 -> Sun 8 rest -> reset on Sat 7
      // Trailing run: Thu 12, Fri 13, Sat 14, (Sun 15 rest), Mon 16, Tue 17 (today)
      "2026-03-12", "2026-03-13", "2026-03-14",
      "2026-03-16", "2026-03-17",
    ];
    const today = "2026-03-17";
    const statuses = getDayStatuses(dates, [0], "2026-03-01", today, 3, today);
    const streak = computeStreak(dates, today, [0]);

    let trailingCount = 0;
    for (let i = statuses.length - 1; i >= 0; i--) {
      const s = statuses[i]!.status;
      if (s === "rest") continue;
      if (s === "done" || s === "grace") {
        trailingCount += 1;
      } else {
        break;
      }
    }

    expect(trailingCount).toBe(5);
    expect(trailingCount).toBe(streak.currentStreak);
  });

  it("handles month boundary at IST midnight accurately", () => {
    // 2026-11-30T18:29:59Z = 2026-11-30 23:59:59 IST
    // 2026-11-30T18:30:00Z = 2026-12-01 00:00:00 IST
    expect(dateStringInKolkata(new Date("2026-11-30T18:29:59Z"))).toBe("2026-11-30");
    expect(dateStringInKolkata(new Date("2026-11-30T18:30:00Z"))).toBe("2026-12-01");
  });
});

describe("GET /api/v1/habits/gym/history", () => {
  beforeEach(() => {
    state.setTodayMock("2026-12-15");
    state.setMonthEndFilter(null);
    state.setCheckinRows([]);
  });

  it("returns 400 INVALID_MONTH for malformed or out-of-bounds month values", async () => {
    for (const bad of ["", "2026-00", "2026-13", "2026-3", "26-12", "invalid"]) {
      const res = await request(app)
        .get(`/api/v1/habits/gym/history?month=${bad}`)
        .set("Authorization", authHeader());
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "INVALID_MONTH" });
    }
  });

  it("returns 400 MONTH_OUT_OF_RANGE with firstMonth and currentMonth", async () => {
    state.setCheckinRows(rowsFromDates(["2026-11-16"]));
    state.setTodayMock("2026-12-15");

    // Before firstMonth: simulate DB returning empty rows for <= 2026-10-31
    state.setMonthEndFilter("2026-10-31");
    const before = await request(app)
      .get("/api/v1/habits/gym/history?month=2026-10")
      .set("Authorization", authHeader());
    expect(before.status).toBe(400);
    expect(before.body).toEqual({
      error: "MONTH_OUT_OF_RANGE",
      firstMonth: "2026-11",
      currentMonth: "2026-12",
    });

    // After currentMonth
    state.setMonthEndFilter("2027-01-31");
    const after = await request(app)
      .get("/api/v1/habits/gym/history?month=2027-01")
      .set("Authorization", authHeader());
    expect(after.status).toBe(400);
    expect(after.body).toEqual({
      error: "MONTH_OUT_OF_RANGE",
      firstMonth: "2026-11",
      currentMonth: "2026-12",
    });
  });

  it("returns 31-day month with pending today, no-store cache, and no coords/photo leaks", async () => {
    state.setTodayMock("2026-12-15");
    state.setCheckinRows(rowsFromDates([
      "2026-11-16",
      "2026-11-19",
      "2026-11-21",
      "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-30",
      "2026-12-02", "2026-12-04",
      "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11",
      "2026-12-14",
    ]));

    const res = await request(app)
      .get("/api/v1/habits/gym/history?month=2026-12")
      .set("Authorization", authHeader());

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.month).toBe("2026-12");
    expect(res.body.firstMonth).toBe("2026-11");
    expect(res.body.currentMonth).toBe("2026-12");
    expect(res.body.todayPending).toBe(true);
    expect(res.body.days).toHaveLength(31);

    const byDate = new Map(
      res.body.days.map((d: { date: string; status: string; checkedInAt?: string }) => [d.date, d]),
    );

    // 3 grace days then 4th miss resets on Dec 7
    expect((byDate.get("2026-12-01") as { status: string }).status).toBe("grace");
    expect((byDate.get("2026-12-03") as { status: string }).status).toBe("grace");
    expect((byDate.get("2026-12-05") as { status: string }).status).toBe("grace");
    expect((byDate.get("2026-12-06") as { status: string }).status).toBe("rest");
    expect((byDate.get("2026-12-07") as { status: string }).status).toBe("missed");
    expect((byDate.get("2026-12-12") as { status: string }).status).toBe("missed");
    // Today pending -> "none" (never missed)
    expect((byDate.get("2026-12-15") as { status: string }).status).toBe("none");
    // Future day -> "none"
    expect((byDate.get("2026-12-20") as { status: string }).status).toBe("none");

    // checkedInAt only on "done" days; no coordinates or photoUrl
    const doneDay = byDate.get("2026-12-14") as Record<string, unknown>;
    expect(doneDay["status"]).toBe("done");
    expect(typeof doneDay["checkedInAt"]).toBe("string");
    expect(doneDay).not.toHaveProperty("lat");
    expect(doneDay).not.toHaveProperty("lng");
    expect(doneDay).not.toHaveProperty("photoUrl");
    const graceDay = byDate.get("2026-12-01") as Record<string, unknown>;
    expect(graceDay).not.toHaveProperty("checkedInAt");

    expect(res.body.stats).toEqual({
      done: 7,
      grace: 3,
      missed: 2,
      rest: 2,
      bestRunInMonth: 5, // Dec 1(g), 2(d), 3(g), 4(d), 5(g)
    });
  });

  it("handles February in a leap year (29 days) with past-month Cache-Control", async () => {
    state.setTodayMock("2024-03-10");
    state.setCheckinRows(rowsFromDates(["2024-02-26", "2024-02-27", "2024-02-29"]));

    const res = await request(app)
      .get("/api/v1/habits/gym/history?month=2024-02")
      .set("Authorization", authHeader());

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, max-age=60");
    expect(res.body.days).toHaveLength(29);
    expect(res.body.todayPending).toBeUndefined();
    // Before first check-in (Feb 26) -> "none"
    expect(res.body.days[0]).toEqual({ date: "2024-02-01", status: "none" });
    expect(res.body.days[24]).toEqual({ date: "2024-02-25", status: "none" });
    expect(res.body.days[25].status).toBe("done");
    expect(res.body.days[27].status).toBe("grace"); // Feb 28
    expect(res.body.days[28].status).toBe("done");  // Feb 29 (leap day)
  });

  it("marks a Sunday check-in as done while keeping it neutral for streak", async () => {
    state.setTodayMock("2026-03-23");
    const dates = [
      "2026-03-16", "2026-03-17", "2026-03-18",
      "2026-03-19", "2026-03-20", "2026-03-21",
      "2026-03-22", // Sunday check-in
      "2026-03-23",
    ];
    state.setCheckinRows(rowsFromDates(dates));

    const res = await request(app)
      .get("/api/v1/habits/gym/history?month=2026-03")
      .set("Authorization", authHeader());

    expect(res.status).toBe(200);
    const sunday = res.body.days.find((d: { date: string }) => d.date === "2026-03-22");
    expect(sunday.status).toBe("done");
    expect(typeof sunday.checkedInAt).toBe("string");
    // Streak stays 7 (Sunday neutral)
    expect(computeStreak(dates, "2026-03-23", [0]).currentStreak).toBe(7);
  });

  it("first-month partial data resets grace on the 1st of the next month", async () => {
    state.setTodayMock("2026-12-03");
    // Nov: start Nov 23, exhaust all 3 Nov grace days (24, 25, 26), check in Nov 27..30
    // Dec: miss Dec 1 -> fresh December grace!
    state.setCheckinRows(rowsFromDates([
      "2026-11-23",
      "2026-11-27", "2026-11-28", "2026-11-30",
      "2026-12-02", "2026-12-03",
    ]));

    const nov = await request(app)
      .get("/api/v1/habits/gym/history?month=2026-11")
      .set("Authorization", authHeader());
    expect(nov.status).toBe(200);
    expect(nov.headers["cache-control"]).toBe("private, max-age=60");
    expect(nov.body.stats.grace).toBe(3);

    const dec = await request(app)
      .get("/api/v1/habits/gym/history?month=2026-12")
      .set("Authorization", authHeader());
    expect(dec.status).toBe(200);
    const dec1 = dec.body.days.find((d: { date: string }) => d.date === "2026-12-01");
    expect(dec1.status).toBe("grace");
    expect(dec.body.stats.grace).toBe(1);
    expect(dec.body.stats.missed).toBe(0);
  });
});
