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

export interface ApiErrorBody {
  error: {
    code:       string;
    message:    string;
    distanceM?: number;
    radiusM?:   number;
  };
}
