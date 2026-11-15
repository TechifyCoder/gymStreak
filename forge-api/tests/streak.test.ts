import { describe, it, expect } from "vitest";
import { computeStreak } from "../src/lib/streak";

// Sunday = 0 (default off-day)

describe("computeStreak", () => {
  it("empty history: streak 0, best 0", () => {
    const r = computeStreak([], "2024-03-14");
    expect(r.currentStreak).toBe(0);
    expect(r.bestStreak).toBe(0);
    expect(r.totalCheckins).toBe(0);
    expect(r.checkedInToday).toBe(false);
  });

  it("one check-in today: streak 1", () => {
    const r = computeStreak(["2024-03-14"], "2024-03-14"); // Thursday
    expect(r.currentStreak).toBe(1);
    expect(r.bestStreak).toBe(1);
    expect(r.checkedInToday).toBe(true);
  });

  it("Mon-Sat full week then Sunday: streak continues across Sunday", () => {
    // Mon 2024-03-11 to Sat 2024-03-16, today is Sun 2024-03-17
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13",
      "2024-03-14", "2024-03-15", "2024-03-16",
    ];
    const r = computeStreak(dates, "2024-03-17"); // Sunday
    expect(r.currentStreak).toBe(6);
    expect(r.todayIsRestDay).toBe(true);
    expect(r.checkedInToday).toBe(false);
  });

  it("streak continues across Sunday into next week", () => {
    // Mon-Sat week 1 + Mon week 2 (today)
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13",
      "2024-03-14", "2024-03-15", "2024-03-16",
      "2024-03-18", // Monday of next week
    ];
    const r = computeStreak(dates, "2024-03-18");
    expect(r.currentStreak).toBe(7); // 6 + Sunday skipped + 1
    expect(r.checkedInToday).toBe(true);
  });

  it("missed Wednesday resets the streak", () => {
    // Mon, Tue checked in. Wed missed. Thu checked in. Today = Thu.
    const dates = ["2024-03-11", "2024-03-12", "2024-03-14"];
    const r = computeStreak(dates, "2024-03-14");
    expect(r.currentStreak).toBe(1); // only Thu counts
    expect(r.bestStreak).toBe(2);     // Mon+Tue
  });

  it("today not checked in keeps yesterday's streak alive", () => {
    // Mon, Tue, Wed checked in. Today is Thu (not checked in yet).
    const dates = ["2024-03-11", "2024-03-12", "2024-03-13"];
    const r = computeStreak(dates, "2024-03-14");
    expect(r.currentStreak).toBe(3);
    expect(r.checkedInToday).toBe(false);
  });

  it("first check-in on Thursday — earlier days are not missed", () => {
    // First ever check-in is Thursday
    const r = computeStreak(["2024-03-14"], "2024-03-14");
    expect(r.currentStreak).toBe(1);
    expect(r.bestStreak).toBe(1);
  });

  it("long gap then restart: current 1, best is old run", () => {
    // 5-day streak, then 10-day gap, then one check-in today
    const old = [
      "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07", "2024-03-08",
    ];
    const r = computeStreak([...old, "2024-03-20"], "2024-03-20"); // Wed
    expect(r.currentStreak).toBe(1);
    expect(r.bestStreak).toBe(5);
  });

  it("best streak larger than current streak", () => {
    // 7-day streak, gap, 2-day current
    const dates = [
      "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07",
      "2024-03-08", "2024-03-09",
      // skip Sun 2024-03-10
      "2024-03-11",
      // gap: miss 12, 13, 14, 15, 16
      "2024-03-18", "2024-03-19", // Mon, Tue
    ];
    const r = computeStreak(dates, "2024-03-19");
    expect(r.currentStreak).toBe(2);
    expect(r.bestStreak).toBe(7); // Mon-Sat + Mon across Sunday
  });

  it("check-in on an off-day doesn't break anything", () => {
    // Someone checks in on Sunday — it's ignored for counting but no error
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13", "2024-03-14",
      "2024-03-15", "2024-03-16",
      "2024-03-17", // Sunday — off day, check-in ignored for streak
      "2024-03-18",
    ];
    const r = computeStreak(dates, "2024-03-18");
    // 6 (Mon-Sat) + 1 (Mon) = 7, Sunday skipped
    expect(r.currentStreak).toBe(7);
  });

  it("milestone detection: streak hits 7", () => {
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13", "2024-03-14",
      "2024-03-15", "2024-03-16",
      // skip Sun 2024-03-17
      "2024-03-18", // 7th counted day
    ];
    const r = computeStreak(dates, "2024-03-18");
    expect(r.currentStreak).toBe(7);
    expect(r.justReachedMilestone).toBe(7);
    expect(r.nextMilestone?.target).toBe(14);
  });

  it("nextMilestone: streak 0 → target 3", () => {
    const r = computeStreak([], "2024-03-14");
    expect(r.nextMilestone).toEqual({ target: 3, daysToGo: 3 });
  });

  it("todayIsRestDay is true on a Sunday", () => {
    const r = computeStreak([], "2024-03-17"); // Sunday
    expect(r.todayIsRestDay).toBe(true);
  });

  it("todayIsRestDay is false on a Monday", () => {
    const r = computeStreak([], "2024-03-18"); // Monday
    expect(r.todayIsRestDay).toBe(false);
  });

  it("missed yesterday, today is not checked in — streak is 0", () => {
    // Checked in Mon. Missed Tue. Today Wed (not checked in).
    const r = computeStreak(["2024-03-11"], "2024-03-13");
    expect(r.currentStreak).toBe(0);
  });
});
