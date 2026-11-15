import { describe, it, expect } from "vitest";
import { todayInKolkata, weekdayOf, dateStringInKolkata } from "../src/lib/date";

describe("dateStringInKolkata", () => {
  it("formats a UTC midnight as IST next day", () => {
    // 2024-03-14 20:00 UTC = 2024-03-15 01:30 IST
    const d = new Date("2024-03-14T20:00:00Z");
    expect(dateStringInKolkata(d)).toBe("2024-03-15");
  });

  it("formats a UTC noon as same IST date", () => {
    // 2024-03-14 06:30 UTC = 2024-03-14 12:00 IST
    const d = new Date("2024-03-14T06:30:00Z");
    expect(dateStringInKolkata(d)).toBe("2024-03-14");
  });

  it("handles IST midnight boundary — 18:29 UTC is still the same IST date", () => {
    // 2024-06-01 18:29 UTC = 2024-06-01 23:59 IST
    const before = new Date("2024-06-01T18:29:00Z");
    expect(dateStringInKolkata(before)).toBe("2024-06-01");
  });

  it("handles IST midnight boundary — 18:30 UTC rolls into next IST date", () => {
    // 2024-06-01 18:30 UTC = 2024-06-02 00:00 IST
    const after = new Date("2024-06-01T18:30:00Z");
    expect(dateStringInKolkata(after)).toBe("2024-06-02");
  });
});

describe("weekdayOf", () => {
  it("returns 0 for a Sunday in IST", () => {
    // 2024-03-10 is a Sunday
    expect(weekdayOf(new Date("2024-03-10T06:00:00Z"))).toBe(0);
  });

  it("returns 1 for a Monday in IST", () => {
    expect(weekdayOf(new Date("2024-03-11T06:00:00Z"))).toBe(1);
  });

  it("returns 6 for a Saturday in IST", () => {
    expect(weekdayOf(new Date("2024-03-16T06:00:00Z"))).toBe(6);
  });

  it("handles IST midnight rollover — still Sunday before 18:30 UTC", () => {
    // 2024-03-10 18:29 UTC = 2024-03-10 23:59 IST → Sunday (0)
    expect(weekdayOf(new Date("2024-03-10T18:29:00Z"))).toBe(0);
  });

  it("handles IST midnight rollover — Monday starts at 18:30 UTC", () => {
    // 2024-03-10 18:30 UTC = 2024-03-11 00:00 IST → Monday (1)
    expect(weekdayOf(new Date("2024-03-10T18:30:00Z"))).toBe(1);
  });
});

describe("todayInKolkata", () => {
  it("returns a string matching YYYY-MM-DD", () => {
    expect(todayInKolkata()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
