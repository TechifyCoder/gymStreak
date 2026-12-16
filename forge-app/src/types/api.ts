/**
 * Forge API types shared between all screens.
 */

export interface GymHabit {
  id:          string;
  name:        string;
  slug:        string;
  offWeekdays: number[];
  locationLat: number | null;
  locationLng: number | null;
  radiusM:     number;
  hasLocation: boolean;
}

export interface CheckinResult {
  id:          string;
  checkinDate: string;
  distanceM:   number | null;
  accuracyM:   number | null;
  valid:       boolean;
}

export interface CheckinResponse {
  checkin:              CheckinResult;
  distanceM:            number;
  currentStreak:        number;
  justReachedMilestone: number | null;
  newBadges?:           number[];
}

export type BadgeTier = "bronze" | "silver" | "sapphire" | "violet" | "legend";

export interface BadgeItem {
  milestone:  number;
  tier:       BadgeTier;
  earned:     boolean;
  earnedDate: string | null;
}

export interface BadgesResponse {
  currentStreak: number;
  bestStreak:    number;
  nextMilestone: number | null;
  daysToNext:    number | null;
  badges:        BadgeItem[];
}

export interface WeekDay {
  date:         string;
  weekdayLabel: string;
  status:       "done" | "missed" | "grace" | "rest" | "today" | "upcoming";
}

export type TodayMissOutcome = "forgiven" | "reset" | null;

export type TodayCheckinStatus = "none" | "started" | "completed";

export interface StartCheckinResponse {
  status:         "started" | "completed";
  startedAt:      string;
  canCompleteAt:  string;
  minStayMinutes: number;
}

export interface GymSummary {
  currentStreak:            number;
  bestStreak:               number;
  totalCheckins:            number;
  checkedInToday:           boolean;
  todayIsRestDay:           boolean;
  nextMilestone:            { target: number; daysToGo: number } | null;
  justReachedMilestone:     number | null;
  forgivenDates?:           string[];
  graceUsedThisMonth?:      number;
  graceRemainingThisMonth?: number;
  graceAllowance?:          number;
  todayMissOutcome?:        TodayMissOutcome;
  todayStatus?:             TodayCheckinStatus;
  startedAt?:               string | null;
  canCompleteAt?:           string | null;
  minStayMinutes?:          number;
  offlineSyncMaxHours?:     number;
  hasLocation:              boolean;
  week:                     WeekDay[];
}

export type HistoryHabit = "gym" | "study";

export type HistoryDayStatus = "done" | "grace" | "missed" | "rest" | "none";

export interface HistoryDay {
  date:             string;
  status:           HistoryDayStatus;
  checkedInAt?:     string;
  verifiedSeconds?: number;
  goalSeconds?:     number;
}

export interface HistoryStats {
  done:                   number;
  grace:                  number;
  missed:                 number;
  rest?:                  number;
  bestRunInMonth:         number;
  totalSeconds?:          number;
  longestSessionSeconds?: number;
}

export interface MonthHistoryResponse {
  month:         string;
  firstMonth:    string;
  currentMonth:  string;
  todayPending?: boolean;
  days:          HistoryDay[];
  stats:         HistoryStats;
}

export interface StatsPeriod {
  done:      number;
  scheduled: number;
}

export interface StatsConsistency30 extends StatsPeriod {
  percent: number | null;
}

export interface StatsMonthlyEntry {
  month:     string;
  done:      number;
  scheduled: number;
}

export interface StatsTimeBuckets {
  morning:   number;
  afternoon: number;
  evening:   number;
  night:     number;
}

export interface StatsDayStatusPoint {
  date:   string;
  status: HistoryDayStatus;
}

export interface StatsResponse {
  totalCheckins:     number;
  currentStreak:     number;
  bestStreak:        number;
  consistency30:     StatsConsistency30;
  thisWeek:          StatsPeriod;
  lastWeek:          StatsPeriod;
  avgCheckinMinutes: number | null;
  bestWeekday:       { weekday: number; count: number } | null;
  monthly:           StatsMonthlyEntry[];
  hasEnoughData:     boolean;
  weekdayCounts?:    number[];
  timeBuckets?:      StatsTimeBuckets;
  last30?:           StatsDayStatusPoint[];
  weeks?:            { thisWeek: HistoryDayStatus[]; lastWeek: HistoryDayStatus[] };
  generatedAt:       string;
}

export interface StudySessionFlags {
  lowFrames?:  boolean;
  clockDrift?: boolean;
  [key: string]: boolean | number | string | undefined;
}

export interface PendingStudyGoal {
  minutes:       number;
  effectiveFrom: string;
}

export interface StudyGoalResponse {
  currentGoalMinutes: number;
  pendingGoal:        PendingStudyGoal | null;
}

export interface StudySummary {
  todayVerifiedSeconds:    number;
  goalSeconds:             number;
  todayGoalSeconds?:       number;
  goalMinutes?:            number;
  pendingGoal?:            PendingStudyGoal | null;
  goalMet:                 boolean;
  sessionsToday?:          number;
  remainingSeconds?:       number;
  currentStreak:           number;
  bestStreak:              number;
  graceUsedThisMonth:      number;
  graceRemainingThisMonth: number;
  graceAllowance:          number;
  todayMissOutcome:        TodayMissOutcome;
  weekStatus:              WeekDay[];
  nextMilestone:           number | null;
  daysToNext:              number | null;
}

export interface StudySessionDTO {
  id:               string;
  day_ist:          string;
  started_at:       string;
  ended_at:         string;
  verified_seconds: number;
  frame_count:      number;
  interval_seconds: number;
  planned_seconds?: number | null;
  flags:            StudySessionFlags;
}

export interface StudySessionUploadResponse {
  session:   StudySessionDTO;
  summary:   StudySummary;
  newBadges: number[];
}

export interface StudySessionsListResponse {
  sessions: StudySessionDTO[];
}

export interface ApiErrorBody {
  error: {
    code:       string;
    message:    string;
    distanceM?: number;
    radiusM?:   number;
  };
}
