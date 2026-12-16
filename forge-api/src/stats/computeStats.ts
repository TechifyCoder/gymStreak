/**
 * computeStats — PURE function. No DB, no clock, no side effects.
 *
 * Uses `computeStreak` and `getDayStatuses` as the single source of truth
 * so stats can never disagree with the streak or the History calendar.
 * All dates and clock minutes are interpreted in Asia/Kolkata.
 */
import { GRACE_DAYS_PER_MONTH } from "../config/streak";
import {
  computeStreak,
  getDayStatuses,
  weekdayOfStr,
  type DayStatus,
} from "../lib/streak";

const IST_TIMEZONE = "Asia/Kolkata";
const MS_PER_DAY = 86_400_000;
const MONDAY_FIRST_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

// ─── Types ────────────────────────────────────────────────────────────────────

export interface StatsCheckinInput {
  date:         string; // "YYYY-MM-DD" in Asia/Kolkata
  checkedInAt:  string; // ISO timestamp string
  completedAt?: string | null; // optional ISO timestamp (falls back to checkedInAt)
}

export interface TimeBuckets {
  morning:   number; // 05:00-10:59 IST
  afternoon: number; // 11:00-15:59 IST
  evening:   number; // 16:00-20:59 IST
  night:     number; // 21:00-04:59 IST
}

export interface DayStatusPoint {
  date:   string;
  status: DayStatus;
}

export interface ComputeStatsInput {
  checkins:       StatsCheckinInput[];
  offWeekdays:    number[]; // 0 = Sunday
  todayIST:       string;   // "YYYY-MM-DD" in Asia/Kolkata
  graceAllowance?: number;
}

export interface StatsResult {
  totalCheckins:     number;
  currentStreak:     number;
  bestStreak:        number;
  consistency30:     { done: number; scheduled: number; percent: number | null };
  thisWeek:          { done: number; scheduled: number };
  lastWeek:          { done: number; scheduled: number };
  avgCheckinMinutes: number | null;
  bestWeekday:       { weekday: number; count: number } | null;
  monthly:           Array<{ month: string; done: number; scheduled: number }>;
  hasEnoughData:     boolean;
  weekdayCounts:     number[]; // 7 entries: 0 = Monday ... 6 = Sunday (all time)
  timeBuckets:       TimeBuckets; // last 90 days IST
  last30:            DayStatusPoint[]; // last 30 IST dates ending today, oldest first
  weeks:             { thisWeek: DayStatus[]; lastWeek: DayStatus[] }; // 7 items each (Mon..Sun)
}

// ─── Pure date helpers (UTC calendar math on YYYY-MM-DD strings) ─────────────

function parseDateUTC(s: string): Date {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtDateUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(dateStr: string, offset: number): string {
  const d = parseDateUTC(dateStr);
  d.setUTCDate(d.getUTCDate() + offset);
  return fmtDateUTC(d);
}

function diffDaysInclusive(from: string, to: string): number {
  if (from > to) return 0;
  return Math.round((parseDateUTC(to).getTime() - parseDateUTC(from).getTime()) / MS_PER_DAY) + 1;
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthBounds(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end:   `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

/**
 * Returns minutes after midnight (0..1439) in Asia/Kolkata for an ISO timestamp.
 * Handles ICU builds that emit hour "24" at midnight.
 */
export function minutesAfterMidnightIST(iso: string): number {
  const dt = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    hour:     "2-digit",
    minute:   "2-digit",
    hour12:   false,
  }).formatToParts(dt);
  const rawHour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const hour = rawHour % 24;
  return hour * 60 + minute;
}

// ─── Core ─────────────────────────────────────────────────────────────────────

export function computeStats(input: ComputeStatsInput): StatsResult {
  const offWeekdays = input.offWeekdays;
  const offSet = new Set(offWeekdays);
  const todayIST = input.todayIST;
  const graceAllowance = input.graceAllowance ?? GRACE_DAYS_PER_MONTH;

  const rawDates = input.checkins.map((c) => c.date);
  const uniqueDates = [...new Set(rawDates)].sort();
  const firstCheckin = uniqueDates[0] ?? null;

  // Reuse computeStreak as the single source of truth for streak counters
  const streak = computeStreak(rawDates, todayIST, offWeekdays);

  const currentMonth = todayIST.slice(0, 7);
  const todayWd = weekdayOfStr(todayIST);
  const daysSinceMonday = todayWd === 0 ? 6 : todayWd - 1;
  const thisWeekStart = addDays(todayIST, -daysSinceMonday);
  const thisWeekEnd = addDays(thisWeekStart, 6);
  const lastWeekStart = addDays(thisWeekStart, -7);
  const lastWeekEnd = addDays(thisWeekStart, -1);
  const sixMonthsStart = monthBounds(shiftMonth(currentMonth, -5)).start;
  const thirtyWindowFloor = addDays(todayIST, -30);

  const earliestNeeded = [
    ...(firstCheckin ? [firstCheckin] : []),
    sixMonthsStart,
    lastWeekStart,
    thirtyWindowFloor,
  ].sort()[0]!;

  // Reuse getDayStatuses so every status matches the History calendar exactly
  const statusEntries = getDayStatuses(
    uniqueDates,
    offWeekdays,
    earliestNeeded,
    todayIST,
    graceAllowance,
    todayIST,
  );
  const statusMap = new Map<string, DayStatus>();
  for (const entry of statusEntries) {
    statusMap.set(entry.date, entry.status);
  }

  const todayIsRestDay = offSet.has(todayWd);
  const checkedInToday = statusMap.get(todayIST) === "done";
  const todayPending = !todayIsRestDay && !checkedInToday;

  // ── consistency30 ──────────────────────────────────────────────────────────
  const end30 = todayPending ? addDays(todayIST, -1) : todayIST;
  const start30 = addDays(end30, -29);
  let c30Done = 0;
  let c30Scheduled = 0;

  if (firstCheckin) {
    for (let d = start30; d <= end30; d = addDays(d, 1)) {
      if (d < firstCheckin) continue;
      if (offSet.has(weekdayOfStr(d))) continue;
      c30Scheduled += 1;
      const s = statusMap.get(d);
      if (s === "done" || s === "grace") c30Done += 1;
    }
  }
  const consistency30 = {
    done:      c30Done,
    scheduled: c30Scheduled,
    percent:   c30Scheduled < 7 ? null : Math.round((c30Done / c30Scheduled) * 100),
  };

  // ── thisWeek & lastWeek (Mon–Sun in IST) ───────────────────────────────────
  const computeWeek = (start: string, end: string): { done: number; scheduled: number } => {
    let done = 0;
    let scheduled = 0;
    if (!firstCheckin) return { done, scheduled };

    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (d > todayIST) continue;
      if (d < firstCheckin) continue;
      if (offSet.has(weekdayOfStr(d))) continue;
      const s = statusMap.get(d) ?? "none";
      if (d === todayIST && s !== "done") continue;
      scheduled += 1;
      if (s === "done" || s === "grace") done += 1;
    }
    return { done, scheduled };
  };

  const thisWeek = computeWeek(thisWeekStart, thisWeekEnd);
  const lastWeek = computeWeek(lastWeekStart, lastWeekEnd);

  // ── avgCheckinMinutes (last 30 calendar days in IST, no wraparound) ────────
  const avgStart = addDays(todayIST, -29);
  const recentCheckins = input.checkins.filter(
    (c) => c.date >= avgStart && c.date <= todayIST,
  );
  const avgCheckinMinutes =
    recentCheckins.length < 3
      ? null
      : Math.round(
          recentCheckins.reduce((sum, c) => sum + minutesAfterMidnightIST(c.checkedInAt), 0) /
            recentCheckins.length,
        );

  // ── bestWeekday (tie breaks to earliest weekday in Monday-first order) ─────
  let bestWeekday: { weekday: number; count: number } | null = null;
  if (streak.totalCheckins >= 7) {
    const counts = new Map<number, number>();
    for (const c of input.checkins) {
      const wd = weekdayOfStr(c.date);
      counts.set(wd, (counts.get(wd) ?? 0) + 1);
    }
    let bestWd = 1;
    let bestCount = -1;
    for (const wd of MONDAY_FIRST_WEEKDAYS) {
      const count = counts.get(wd) ?? 0;
      if (count > bestCount) {
        bestCount = count;
        bestWd = wd;
      }
    }
    bestWeekday = { weekday: bestWd, count: bestCount };
  }

  // ── monthly (last 6 calendar months including current) ─────────────────────
  // `done` counts strictly status === "done" so it agrees with v1.4 History stats.done.
  const monthly: Array<{ month: string; done: number; scheduled: number }> = [];
  for (let offset = -5; offset <= 0; offset++) {
    const month = shiftMonth(currentMonth, offset);
    const { start, end } = monthBounds(month);
    const effectiveEnd = month === currentMonth ? todayIST : end;

    let done = 0;
    let scheduled = 0;
    for (let d = start; d <= effectiveEnd; d = addDays(d, 1)) {
      const s = statusMap.get(d) ?? "none";
      if (s === "done") done += 1;
      if (!firstCheckin || d < firstCheckin) continue;
      if (offSet.has(weekdayOfStr(d))) continue;
      if (d === todayIST && s !== "done") continue;
      scheduled += 1;
    }

    // Never report done > scheduled (e.g. if user checked in on a rest day)
    monthly.push({ month, done, scheduled: Math.max(scheduled, done) });
  }

  // ── weekdayCounts (all time, Monday = 0 ... Sunday = 6) ────────────────────
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
  for (const c of input.checkins) {
    const wd = weekdayOfStr(c.date); // 0 = Sun, 1 = Mon ... 6 = Sat
    const idx = wd === 0 ? 6 : wd - 1;
    weekdayCounts[idx] = (weekdayCounts[idx] ?? 0) + 1;
  }

  // ── timeBuckets (last 90 days IST, using completedAt or checkedInAt) ───────
  const ninetyStart = addDays(todayIST, -89);
  const timeBuckets: TimeBuckets = {
    morning:   0,
    afternoon: 0,
    evening:   0,
    night:     0,
  };
  for (const c of input.checkins) {
    if (c.date < ninetyStart || c.date > todayIST) continue;
    const ts = c.completedAt ?? c.checkedInAt;
    const hour = Math.floor(minutesAfterMidnightIST(ts) / 60);
    if (hour >= 5 && hour <= 10) {
      timeBuckets.morning += 1;
    } else if (hour >= 11 && hour <= 15) {
      timeBuckets.afternoon += 1;
    } else if (hour >= 16 && hour <= 20) {
      timeBuckets.evening += 1;
    } else {
      timeBuckets.night += 1;
    }
  }

  // ── last30 (30 IST dates ending todayIST, oldest first) ────────────────────
  const last30: DayStatusPoint[] = [];
  const last30Start = addDays(todayIST, -29);
  for (let d = last30Start; d <= todayIST; d = addDays(d, 1)) {
    last30.push({ date: d, status: statusMap.get(d) ?? "none" });
  }

  // ── weeks (7 statuses Mon..Sun; "none" for future days) ────────────────────
  const buildWeekStatuses = (start: string): DayStatus[] => {
    const out: DayStatus[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      out.push(d > todayIST ? "none" : (statusMap.get(d) ?? "none"));
    }
    return out;
  };
  const weeks = {
    thisWeek: buildWeekStatuses(thisWeekStart),
    lastWeek: buildWeekStatuses(lastWeekStart),
  };

  const hasEnoughData = firstCheckin !== null && diffDaysInclusive(firstCheckin, todayIST) >= 7;

  return {
    totalCheckins: streak.totalCheckins,
    currentStreak: streak.currentStreak,
    bestStreak:    streak.bestStreak,
    consistency30,
    thisWeek,
    lastWeek,
    avgCheckinMinutes,
    bestWeekday,
    monthly,
    hasEnoughData,
    weekdayCounts,
    timeBuckets,
    last30,
    weeks,
  };
}
