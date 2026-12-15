import { describe, it, expect } from "vitest";
import { computeStreak } from "../src/lib/streak";
import { GRACE_DAYS_PER_MONTH } from "../src/config/streak";

// Sunday = 0 (default off-day)

describe("computeStreak (with 3 grace days/month)", () => {
  it("empty history: streak 0, best 0, full grace, todayMissOutcome null", () => {
    const r = computeStreak([], "2024-03-14");
    expect(r.currentStreak).toBe(0);
    expect(r.bestStreak).toBe(0);
    expect(r.totalCheckins).toBe(0);
    expect(r.checkedInToday).toBe(false);
    expect(r.forgivenDates).toEqual([]);
    expect(r.graceUsedThisMonth).toBe(0);
    expect(r.graceRemainingThisMonth).toBe(GRACE_DAYS_PER_MONTH);
    expect(r.graceAllowance).toBe(GRACE_DAYS_PER_MONTH);
    expect(r.todayMissOutcome).toBeNull();
  });

  it("one check-in today: streak 1, full grace, todayMissOutcome null", () => {
    const r = computeStreak(["2024-03-14"], "2024-03-14"); // Thursday
    expect(r.currentStreak).toBe(1);
    expect(r.bestStreak).toBe(1);
    expect(r.checkedInToday).toBe(true);
    expect(r.forgivenDates).toEqual([]);
    expect(r.graceUsedThisMonth).toBe(0);
    expect(r.graceRemainingThisMonth).toBe(3);
    expect(r.todayMissOutcome).toBeNull();
  });

  it("Mon-Sat full week then Sunday: streak continues across Sunday without using grace", () => {
    // Mon 2024-03-11 to Sat 2024-03-16, today is Sun 2024-03-17
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13",
      "2024-03-14", "2024-03-15", "2024-03-16",
    ];
    const r = computeStreak(dates, "2024-03-17"); // Sunday
    expect(r.currentStreak).toBe(6);
    expect(r.todayIsRestDay).toBe(true);
    expect(r.checkedInToday).toBe(false);
    expect(r.forgivenDates).toEqual([]);
    expect(r.graceUsedThisMonth).toBe(0);
    expect(r.todayMissOutcome).toBeNull();
  });

  it("streak continues across Sunday into next week", () => {
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13",
      "2024-03-14", "2024-03-15", "2024-03-16",
      "2024-03-18", // Monday of next week
    ];
    const r = computeStreak(dates, "2024-03-18");
    expect(r.currentStreak).toBe(7); // 6 + Sunday skipped + 1
    expect(r.checkedInToday).toBe(true);
    expect(r.forgivenDates).toEqual([]);
  });

  it("one missed Wednesday: forgiven, streak continues without counting Wednesday", () => {
    // Mon, Tue checked in. Wed missed. Thu checked in. Today = Thu.
    const dates = ["2024-03-11", "2024-03-12", "2024-03-14"];
    const r = computeStreak(dates, "2024-03-14");
    expect(r.currentStreak).toBe(3); // Mon + Tue + Thu (Wed forgiven, not counted)
    expect(r.bestStreak).toBe(3);
    expect(r.forgivenDates).toEqual(["2024-03-13"]);
    expect(r.graceUsedThisMonth).toBe(1);
    expect(r.graceRemainingThisMonth).toBe(2);
    expect(r.graceAllowance).toBe(3);
  });

  it("exactly 3 misses in one month: all forgiven, streak stays alive", () => {
    // Mar 2024: Mon 4, Tue 5, (miss Wed 6), Thu 7, (miss Fri 8), Sat 9,
    // (Sun 10 rest), (miss Mon 11), Tue 12 (today)
    const dates = ["2024-03-04", "2024-03-05", "2024-03-07", "2024-03-09", "2024-03-12"];
    const r = computeStreak(dates, "2024-03-12");
    expect(r.currentStreak).toBe(5);
    expect(r.bestStreak).toBe(5);
    expect(r.forgivenDates).toEqual(["2024-03-06", "2024-03-08", "2024-03-11"]);
    expect(r.graceUsedThisMonth).toBe(3);
    expect(r.graceRemainingThisMonth).toBe(0);
    expect(r.todayMissOutcome).toBeNull(); // already checked in today
  });

  it("4th miss in the same month: streak resets to 0", () => {
    // 3 misses forgiven (6, 8, 11), 4th miss on Wed 13 resets streak
    const dates = ["2024-03-04", "2024-03-05", "2024-03-07", "2024-03-09", "2024-03-12"];
    const r = computeStreak(dates, "2024-03-14"); // Thu 14 not checked in
    expect(r.currentStreak).toBe(0);
    expect(r.bestStreak).toBe(5);
    expect(r.forgivenDates).toEqual(["2024-03-06", "2024-03-08", "2024-03-11"]);
    expect(r.graceUsedThisMonth).toBe(3);
    expect(r.graceRemainingThisMonth).toBe(0);
    expect(r.todayMissOutcome).toBeNull(); // streak is 0
  });

  it("after a reset caused by the 4th miss, later misses in the same month spend no grace and get no grace", () => {
    // Mon 4, Tue 5 -> miss Wed 6 (#1), Thu 7 (#2), Fri 8 (#3), Sat 9 (#4 -> reset)
    // Sun 10 rest -> miss Mon 11 (streak 0, nothing spent)
    // Check in Tue 12 (streak 1) -> miss Wed 13 (no grace left in March -> reset to 0!)
    // Today Thu 14 (not checked in)
    const dates = ["2024-03-04", "2024-03-05", "2024-03-12"];
    const r = computeStreak(dates, "2024-03-14");
    expect(r.currentStreak).toBe(0);
    expect(r.bestStreak).toBe(2);
    expect(r.forgivenDates).toEqual(["2024-03-06", "2024-03-07", "2024-03-08"]);
    expect(r.graceUsedThisMonth).toBe(3);
    expect(r.graceRemainingThisMonth).toBe(0);
    expect(r.todayMissOutcome).toBeNull();
  });

  it("new month after a reset gives a fresh 3 grace days", () => {
    // Exhaust March grace + reset on Mar 9; restart Mar 30 (Sat); Sun 31 rest;
    // Miss Apr 1 (Mon) -> forgiven with April's fresh grace; check in Apr 2 (Tue).
    const dates = ["2024-03-04", "2024-03-05", "2024-03-30", "2024-04-02"];
    const r = computeStreak(dates, "2024-04-02");
    expect(r.currentStreak).toBe(2); // Mar 30 + Apr 2 (Sun 31 rest, Apr 1 forgiven)
    expect(r.bestStreak).toBe(2);
    expect(r.forgivenDates).toEqual(["2024-03-06", "2024-03-07", "2024-03-08", "2024-04-01"]);
    expect(r.graceUsedThisMonth).toBe(1);
    expect(r.graceRemainingThisMonth).toBe(2);
  });

  it("misses on the last day of one month and first day of the next count in their own months", () => {
    // Jan 2025: 31 days. Check in Jan 27 (Mon), miss Jan 28, 29, 30 (all 3 Jan grace used),
    // Wait: Jan 31 (Fri) is 4th miss? Let's instead use 2 earlier misses in Jan + Jan 31 (3rd Jan miss) + Feb 1 (1st Feb miss)!
    const dates = [
      "2025-01-20", // Mon
      // miss Jan 21 (Jan #1)
      "2025-01-22", // Wed
      // miss Jan 23 (Jan #2)
      "2025-01-24", // Fri
      "2025-01-25", "2025-01-27", "2025-01-28", "2025-01-29", "2025-01-30",
      // miss Jan 31 (Fri) -> Jan #3
      // miss Feb 1 (Sat)  -> Feb #1
      // Sun Feb 2 rest
      "2025-02-03", // Mon (today)
    ];
    const r = computeStreak(dates, "2025-02-03");
    expect(r.currentStreak).toBe(9);
    expect(r.bestStreak).toBe(9);
    expect(r.forgivenDates).toEqual(["2025-01-21", "2025-01-23", "2025-01-31", "2025-02-01"]);
    expect(r.graceUsedThisMonth).toBe(1); // Feb only
    expect(r.graceRemainingThisMonth).toBe(2);
  });

  it("misses before the first check-in are ignored and spend no grace", () => {
    const r = computeStreak(["2024-03-14"], "2024-03-14"); // Thursday
    expect(r.currentStreak).toBe(1);
    expect(r.bestStreak).toBe(1);
    expect(r.forgivenDates).toEqual([]);
    expect(r.graceUsedThisMonth).toBe(0);
    expect(r.graceRemainingThisMonth).toBe(3);
  });

  it("today not checked in keeps streak and sets todayMissOutcome to forgiven when grace remains", () => {
    // Mon, Tue, Wed checked in. Today is Thu (not checked in yet). 3 grace left.
    const dates = ["2024-03-11", "2024-03-12", "2024-03-13"];
    const r = computeStreak(dates, "2024-03-14");
    expect(r.currentStreak).toBe(3);
    expect(r.checkedInToday).toBe(false);
    expect(r.graceUsedThisMonth).toBe(0);
    expect(r.graceRemainingThisMonth).toBe(3);
    expect(r.todayMissOutcome).toBe("forgiven");
  });

  it("today not checked in sets todayMissOutcome to reset when 0 grace remains and streak > 0", () => {
    // 3 misses already forgiven in March; streak still alive; today is scheduled & unchecked
    const dates = ["2024-03-04", "2024-03-05", "2024-03-07", "2024-03-09", "2024-03-12"];
    const r = computeStreak(dates, "2024-03-13"); // Wed 13 not checked in
    expect(r.currentStreak).toBe(5);
    expect(r.checkedInToday).toBe(false);
    expect(r.graceUsedThisMonth).toBe(3);
    expect(r.graceRemainingThisMonth).toBe(0);
    expect(r.todayMissOutcome).toBe("reset");
  });

  it("todayMissOutcome is null on rest day, when checked in, or when streak is 0", () => {
    // Checked in
    expect(computeStreak(["2024-03-11"], "2024-03-11").todayMissOutcome).toBeNull();
    // Rest day (Sunday)
    expect(computeStreak(["2024-03-16"], "2024-03-17").todayMissOutcome).toBeNull();
    // Streak is 0 (missed 4+ days)
    expect(computeStreak(["2024-03-04"], "2024-03-12").todayMissOutcome).toBeNull();
  });

  it("a check-in on a Sunday is neutral (does not count, does not break, spends no grace)", () => {
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13", "2024-03-14",
      "2024-03-15", "2024-03-16",
      "2024-03-17", // Sunday — off day
      "2024-03-18",
    ];
    const r = computeStreak(dates, "2024-03-18");
    expect(r.currentStreak).toBe(7); // 6 (Mon-Sat) + 1 (Mon)
    expect(r.forgivenDates).toEqual([]);
    expect(r.graceUsedThisMonth).toBe(0);
  });

  it("long gap then restart: current 1, best is old run, only first 3 misses spent grace", () => {
    const old = [
      "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07", "2024-03-08",
    ];
    // Mar 9 (Sat) #1, Sun 10 rest, Mar 11 #2, Mar 12 #3, Mar 13 #4 (reset), Mar 14..19 (streak 0)
    const r = computeStreak([...old, "2024-03-20"], "2024-03-20");
    expect(r.currentStreak).toBe(1);
    expect(r.bestStreak).toBe(5);
    expect(r.forgivenDates).toEqual(["2024-03-09", "2024-03-11", "2024-03-12"]);
    expect(r.graceUsedThisMonth).toBe(3);
    expect(r.graceRemainingThisMonth).toBe(0);
  });

  it("best streak larger than current streak after a reset", () => {
    const dates = [
      "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07",
      "2024-03-08", "2024-03-09",
      // Sun 2024-03-10 rest
      "2024-03-11",
      // miss 12 (#1), 13 (#2), 14 (#3), 15 (#4 -> reset), 16 (streak 0)
      // Sun 2024-03-17 rest
      "2024-03-18", "2024-03-19",
    ];
    const r = computeStreak(dates, "2024-03-19");
    expect(r.currentStreak).toBe(2);
    expect(r.bestStreak).toBe(7);
    expect(r.forgivenDates).toEqual(["2024-03-12", "2024-03-13", "2024-03-14"]);
  });

  it("handles 31-day month and February (leap year 2024 and non-leap 2025)", () => {
    // Leap-year February 2024: 29 days (Thu Feb 29)
    const leapDates = [
      "2024-02-26", "2024-02-27", // Mon, Tue
      // miss Wed 2024-02-28 (Feb #1)
      "2024-02-29",               // Thu (leap day)
      // miss Fri 2024-03-01 (Mar #1)
      "2024-03-02",               // Sat (today)
    ];
    const leap = computeStreak(leapDates, "2024-03-02");
    expect(leap.currentStreak).toBe(4);
    expect(leap.forgivenDates).toEqual(["2024-02-28", "2024-03-01"]);
    expect(leap.graceUsedThisMonth).toBe(1);
    expect(leap.graceRemainingThisMonth).toBe(2);

    // Non-leap February 2025: 28 days (Fri Feb 28 -> Sat Mar 1)
    const nonLeapDates = [
      "2025-02-26", // Wed
      // miss Thu 2025-02-27 (Feb #1)
      // miss Fri 2025-02-28 (Feb #2)
      // miss Sat 2025-03-01 (Mar #1)
      // Sun 2025-03-02 rest
      "2025-03-03", // Mon (today)
    ];
    const nonLeap = computeStreak(nonLeapDates, "2025-03-03");
    expect(nonLeap.currentStreak).toBe(2);
    expect(nonLeap.forgivenDates).toEqual(["2025-02-27", "2025-02-28", "2025-03-01"]);
    expect(nonLeap.graceUsedThisMonth).toBe(1);
    expect(nonLeap.graceRemainingThisMonth).toBe(2);
  });

  it("milestone detection: streak hits 7", () => {
    const dates = [
      "2024-03-11", "2024-03-12", "2024-03-13", "2024-03-14",
      "2024-03-15", "2024-03-16",
      // Sun 2024-03-17 rest
      "2024-03-18",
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

  it("todayIsRestDay reflects Sunday vs Monday", () => {
    expect(computeStreak([], "2024-03-17").todayIsRestDay).toBe(true);
    expect(computeStreak([], "2024-03-18").todayIsRestDay).toBe(false);
  });

  it("missed yesterday, today not checked in: forgiven by grace so streak stays 1", () => {
    // Checked in Mon. Missed Tue (grace #1). Today Wed (not checked in).
    const r = computeStreak(["2024-03-11"], "2024-03-13");
    expect(r.currentStreak).toBe(1);
    expect(r.forgivenDates).toEqual(["2024-03-12"]);
    expect(r.graceUsedThisMonth).toBe(1);
    expect(r.graceRemainingThisMonth).toBe(2);
    expect(r.todayMissOutcome).toBe("forgiven");
  });

  it("tracks milestoneDates using the single-source MILESTONES list (earliest date wins)", () => {
    const run1 = [
      "2024-03-04", "2024-03-05", "2024-03-06", "2024-03-07",
      "2024-03-08", "2024-03-09",
      "2024-03-11", // 7th day of run 1
    ];
    // Reset after Mar 12..15 misses, then reach 3 again on Mar 20
    const run2 = ["2024-03-18", "2024-03-19", "2024-03-20"];
    const r = computeStreak([...run1, ...run2], "2024-03-20");
    expect(r.milestoneDates[3]).toBe("2024-03-06");
    expect(r.milestoneDates[7]).toBe("2024-03-11");
    expect(r.milestoneDates[14]).toBeUndefined();
  });
});
