/**
 * Preview script for plain-language insights copy (Forge polish A2).
 *
 * Run with:
 *   ..\forge-api\node_modules\.bin\tsx.cmd scripts/preview-insights.ts
 */
import {
  FREE_PASS_EXPLANATION,
  badgesEarnedLine,
  bestDayLine,
  buildingStatsLine,
  daysShowedUpLine,
  formatStudyDuration,
  freePassRemainingLine,
  lastWeekLine,
  studiedTodayShareLine,
  studyAvgOnStudyDaysLine,
  studyGoalDaysThisWeekLine,
  studyGoalLast14Line,
  studyLastWeekTimeLine,
  studyLongestSessionLine,
  studyThisWeekTimeLine,
  studyUsualStartTimeLine,
  thisWeekLine,
  usualTimeBucketLine,
  usualTimeLine,
  MONTHS_GRAPH_CAPTION,
  monthBarLabel,
  statsUnlockLine,
} from "../src/copy/insights";
import { computeStudyInsights } from "../src/study/computeStudyInsights";
import type { StudySessionDTO, StudySummary } from "../src/types/api";

console.log("=== Plain-language insights (A2) ===");
console.log("  daysShowedUp (22/26):", daysShowedUpLine(22, 26));
console.log("  daysShowedUp (<7 hidden):", daysShowedUpLine(4, 5));
console.log("  thisWeek (4/5):", thisWeekLine(4, 5));
console.log("  thisWeek singular (1/1):", thisWeekLine(1, 1));
console.log("  lastWeek (5/6):", lastWeekLine(5, 6));
console.log("  lastWeek singular (1/1):", lastWeekLine(1, 1));
console.log("  usualTime (18:40):", usualTimeLine(18 * 60 + 40));
console.log("  usualTime (null):", usualTimeLine(null));
console.log("  bestDay (Monday):", bestDayLine({ weekday: 1, count: 4 }));
console.log("  bestDay (null):", bestDayLine(null));
console.log("  badgesEarned (4/13):", badgesEarnedLine(4, 13));
console.log("  freePassRemaining (2/3):", freePassRemainingLine(2, 3));
console.log("  buildingStats (1):", buildingStatsLine(1));
console.log("  freePassExplanation:", FREE_PASS_EXPLANATION);

console.log("\n=== Study insights (B3) ===");
console.log("  zero study this week:", studyThisWeekTimeLine(0));
console.log("  exactly 1 hour (3600s):", formatStudyDuration(3600), "|", studyThisWeekTimeLine(3600));
console.log("  59 min (3540s):", formatStudyDuration(3540), "|", studyLongestSessionLine(3540));
console.log("  1 min (60s):", formatStudyDuration(60), "|", studiedTodayShareLine(60));
console.log("  last week (7h 10m):", studyLastWeekTimeLine(7 * 3600 + 10 * 60));
console.log("  goal days (4/5):", studyGoalDaysThisWeekLine(4, 5));
console.log("  goal days singular (1/1):", studyGoalDaysThisWeekLine(1, 1));
console.log("  avg study day (2h 20m):", studyAvgOnStudyDaysLine(2 * 3600 + 20 * 60));
console.log("  usual start (19:30):", studyUsualStartTimeLine(19 * 60 + 30));
console.log("  usual start (null):", studyUsualStartTimeLine(null));

// Mid-week goal change fixture: Mon (2026-12-14) 1h under 1h goal (done),
// Tue (2026-12-15) 1h 59m under 2h goal (missed/grace), Wed (2026-12-16) 1 min today.
const midWeekSessions: StudySessionDTO[] = [
  {
    id: "s1",
    day_ist: "2026-12-14",
    started_at: "2026-12-14T14:00:00.000Z", // 7:30 PM IST
    ended_at: "2026-12-14T15:00:00.000Z",
    verified_seconds: 3600,
    frame_count: 60,
    interval_seconds: 60,
    flags: {},
  },
  {
    id: "s2",
    day_ist: "2026-12-15",
    started_at: "2026-12-15T14:00:00.000Z", // 7:30 PM IST
    ended_at: "2026-12-15T15:59:00.000Z",
    verified_seconds: 3540 + 3600, // 1h 59m
    frame_count: 119,
    interval_seconds: 60,
    flags: {},
  },
];
const midWeekSummary: StudySummary = {
  todayVerifiedSeconds: 60,
  goalSeconds: 7200,
  goalMet: false,
  currentStreak: 1,
  bestStreak: 1,
  graceUsedThisMonth: 1,
  graceRemainingThisMonth: 2,
  graceAllowance: 3,
  todayMissOutcome: "forgiven",
  nextMilestone: 3,
  daysToNext: 2,
  weekStatus: [
    { date: "2026-12-14", weekdayLabel: "Mon", status: "done" },
    { date: "2026-12-15", weekdayLabel: "Tue", status: "grace" },
    { date: "2026-12-16", weekdayLabel: "Wed", status: "today" },
    { date: "2026-12-17", weekdayLabel: "Thu", status: "upcoming" },
    { date: "2026-12-18", weekdayLabel: "Fri", status: "upcoming" },
    { date: "2026-12-19", weekdayLabel: "Sat", status: "upcoming" },
    { date: "2026-12-20", weekdayLabel: "Sun", status: "upcoming" },
  ],
};
const computed = computeStudyInsights({
  sessions: midWeekSessions,
  summary: midWeekSummary,
  todayIST: "2026-12-16",
});
console.log("\n=== Mid-week goal change fixture (<3 sessions hides usual start) ===");
for (const s of computed.sentences) console.log("  -", s);

console.log("\n=== Graph captions (C2b) ===");
console.log("  unlock (0 days):", statsUnlockLine(0));
console.log("  unlock (1 day):", statsUnlockLine(1));
console.log("  unlock (5 days):", statsUnlockLine(5));
console.log("  monthBar (0 gym days):", monthBarLabel(0, 0, false));
console.log("  monthBar (22/26 past):", monthBarLabel(22, 26, false));
console.log("  monthBar (7/12 current):", monthBarLabel(7, 12, true));
console.log("  monthsCaption:", MONTHS_GRAPH_CAPTION);
console.log("  usualTimeBucket (<7 hidden):", usualTimeBucketLine({ morning: 2, afternoon: 1, evening: 2, night: 0 }));
console.log("  usualTimeBucket (evening):", usualTimeBucketLine({ morning: 2, afternoon: 1, evening: 5, night: 1 }));
console.log("  studyGoalLast14 (9/14):", studyGoalLast14Line(9, 14));
console.log("  studyGoalLast14 (1/1):", studyGoalLast14Line(1, 1));
