/**
 * Pure Study insights calculator — derives simple insights from the last 30
 * Study sessions (GET /api/v1/study/sessions) and StudySummary.
 *
 * No React, Expo, or network imports. When data is truncated or missing, the
 * affected metric returns null instead of guessing.
 */
import {
  studyAvgOnStudyDaysLine,
  studyGoalDaysThisWeekLine,
  studyLastWeekTimeLine,
  studyLongestSessionLine,
  studyThisWeekTimeLine,
  studyUsualStartTimeLine,
} from "../copy/insights";
import type { StudySessionDTO, StudySummary } from "../types/api";

const IST_TIMEZONE = "Asia/Kolkata";
const MAX_FETCHED_SESSIONS = 30;

export interface StudyInsightsResult {
  thisWeekSeconds:       number | null;
  lastWeekSeconds:       number | null;
  goalDaysDone:          number;
  goalDaysScheduled:     number;
  longestSessionSeconds: number | null;
  avgStudyDaySeconds:    number | null;
  avgStartMinutes:       number | null;
  sentences:             string[];
}

function parseUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDays(dateStr: string, delta: number): string {
  const d = parseUTC(dateStr);
  d.setUTCDate(d.getUTCDate() + delta);
  return fmtUTC(d);
}

function startMinutesIST(iso: string): number | null {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    hour:     "2-digit",
    minute:   "2-digit",
    hour12:   false,
  }).formatToParts(dt);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "NaN");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "NaN");
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return (hour % 24) * 60 + minute;
}

/** Circular mean of minute-of-day values (handles midnight-adjacent starts). */
function circularMeanMinutes(values: number[]): number | null {
  if (values.length === 0) return null;
  let sinSum = 0;
  let cosSum = 0;
  for (const mins of values) {
    const rad = (mins / 1440) * Math.PI * 2;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  if (Math.abs(sinSum) < 1e-9 && Math.abs(cosSum) < 1e-9) return null;
  let angle = Math.atan2(sinSum, cosSum);
  if (angle < 0) angle += Math.PI * 2;
  return Math.round((angle / (Math.PI * 2)) * 1440) % 1440;
}

export function computeStudyInsights(params: {
  sessions: StudySessionDTO[];
  summary?: StudySummary;
  todayIST: string;
}): StudyInsightsResult {
  const { sessions, summary, todayIST } = params;

  const todayUTC = parseUTC(todayIST);
  const todayWd = todayUTC.getUTCDay();
  const daysSinceMon = todayWd === 0 ? 6 : todayWd - 1;
  const thisWeekStart = shiftDays(todayIST, -daysSinceMon);
  const lastWeekStart = shiftDays(thisWeekStart, -7);
  const lastWeekEnd = shiftDays(thisWeekStart, -1);

  const isTruncated = sessions.length >= MAX_FETCHED_SESSIONS;
  const oldestDay =
    sessions.length > 0
      ? sessions.reduce((min, s) => (s.day_ist < min ? s.day_ist : min), sessions[0]!.day_ist)
      : null;

  // 1. This week total time (skip if truncated past week start)
  const canThisWeek = !isTruncated || (oldestDay !== null && oldestDay <= thisWeekStart);
  let thisWeekSeconds: number | null = null;
  if (canThisWeek && (sessions.length > 0 || summary !== undefined)) {
    let sum = 0;
    for (const s of sessions) {
      if (s.day_ist >= thisWeekStart && s.day_ist <= todayIST) {
        sum += Math.max(0, s.verified_seconds);
      }
    }
    thisWeekSeconds = sum;
  }

  // 2. Last week total time (skip if truncated past last week start or user wasn't active yet)
  const canLastWeek =
    oldestDay !== null &&
    oldestDay <= lastWeekEnd &&
    (!isTruncated || oldestDay <= lastWeekStart);
  let lastWeekSeconds: number | null = null;
  if (canLastWeek) {
    let sum = 0;
    for (const s of sessions) {
      if (s.day_ist >= lastWeekStart && s.day_ist <= lastWeekEnd) {
        sum += Math.max(0, s.verified_seconds);
      }
    }
    lastWeekSeconds = sum;
  }

  // 3. Goal days reached this week (strictly from server weekStatus so mid-week goal changes match)
  let goalDaysDone = 0;
  let goalDaysScheduled = 0;
  for (const day of summary?.weekStatus ?? []) {
    if (day.date > todayIST) continue;
    if (day.status === "done") {
      goalDaysDone += 1;
      goalDaysScheduled += 1;
    } else if (day.status === "grace" || day.status === "missed") {
      goalDaysScheduled += 1;
    }
  }

  // 4. Longest session
  let longestSessionSeconds: number | null = null;
  for (const s of sessions) {
    if (s.verified_seconds > 0 && (longestSessionSeconds === null || s.verified_seconds > longestSessionSeconds)) {
      longestSessionSeconds = s.verified_seconds;
    }
  }

  // 5. Average total study time on study days
  const perDay = new Map<string, number>();
  for (const s of sessions) {
    if (s.verified_seconds <= 0) continue;
    perDay.set(s.day_ist, (perDay.get(s.day_ist) ?? 0) + s.verified_seconds);
  }
  let avgStudyDaySeconds: number | null = null;
  if (perDay.size > 0) {
    let sum = 0;
    for (const v of perDay.values()) sum += v;
    avgStudyDaySeconds = Math.floor(sum / perDay.size);
  }

  // 6. Usual start time (hide if fewer than 3 sessions)
  let avgStartMinutes: number | null = null;
  if (sessions.length >= 3) {
    const startMins = sessions
      .map((s) => startMinutesIST(s.started_at))
      .filter((v): v is number => v !== null);
    if (startMins.length >= 3) {
      avgStartMinutes = circularMeanMinutes(startMins);
    }
  }

  const ordered = [
    studyThisWeekTimeLine(thisWeekSeconds),
    studyGoalDaysThisWeekLine(goalDaysDone, goalDaysScheduled),
    studyLastWeekTimeLine(lastWeekSeconds),
    studyLongestSessionLine(longestSessionSeconds),
    studyAvgOnStudyDaysLine(avgStudyDaySeconds),
    studyUsualStartTimeLine(avgStartMinutes),
  ];

  const sentences = ordered.filter((line): line is string => line !== null);

  return {
    thisWeekSeconds,
    lastWeekSeconds,
    goalDaysDone,
    goalDaysScheduled,
    longestSessionSeconds,
    avgStudyDaySeconds,
    avgStartMinutes,
    sentences,
  };
}
