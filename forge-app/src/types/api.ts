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
  hasLocation:              boolean;
  week:                     WeekDay[];
}

export type HistoryDayStatus = "done" | "grace" | "missed" | "rest" | "none";

export interface HistoryDay {
  date:         string;
  status:       HistoryDayStatus;
  checkedInAt?: string;
}

export interface HistoryStats {
  done:           number;
  grace:          number;
  missed:         number;
  rest:           number;
  bestRunInMonth: number;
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
  generatedAt:       string;
}

export interface ApiErrorBody {
  error: {
    code:       string;
    message:    string;
    distanceM?: number;
    radiusM?:   number;
  };
}
