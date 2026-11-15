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

export interface ApiErrorBody {
  error: {
    code:       string;
    message:    string;
    distanceM?: number;
    radiusM?:   number;
  };
}
