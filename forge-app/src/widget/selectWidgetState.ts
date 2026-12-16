/**
 * selectWidgetState — PURE function. ZERO React, Expo, or library imports.
 *
 * Computes the exact display state for ForgeSmall and ForgeWide from a stored
 * WidgetSnapshot and the current Asia/Kolkata calendar date string.
 */
import type { WidgetSnapshot, WidgetTodayStatus } from "./types";

export type WidgetViewKind =
  | "empty"
  | "stale"
  | "rest"
  | "started"
  | "completed"
  | "pending";

export type HexColorString = `#${string}`;

export interface WidgetViewState {
  kind:       WidgetViewKind;
  streak:     number | null;
  bestStreak: number | null;
  dimmed:     boolean;
  dotColor:   HexColorString;
  statusText: string;
  badgeLine:  string | null;
}

const COLOR_COMPLETED: HexColorString = "#3DDC97";
const COLOR_ACCENT:    HexColorString = "#FF7A1A";
const COLOR_REST:      HexColorString = "#8A8A93";
const COLOR_MUTED:     HexColorString = "#55555C";

const VALID_STATUSES = new Set<string>(["none", "started", "completed", "rest"]);

function toNonNegInt(value: unknown, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

/**
 * Safely parses stored JSON from AsyncStorage key `widget:snapshot`.
 * Returns null for missing, corrupted, or malformed values.
 */
export function parseWidgetSnapshot(raw: string | null | undefined): WidgetSnapshot | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown> | null;
    if (!obj || typeof obj !== "object") return null;
    if (typeof obj["dateIST"] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(obj["dateIST"])) {
      return null;
    }
    const statusRaw = obj["todayStatus"];
    const todayStatus: WidgetTodayStatus =
      typeof statusRaw === "string" && VALID_STATUSES.has(statusRaw)
        ? (statusRaw as WidgetTodayStatus)
        : "none";

    const nextMilestoneRaw = obj["nextMilestone"];
    const nextMilestone =
      typeof nextMilestoneRaw === "number" && Number.isFinite(nextMilestoneRaw) && nextMilestoneRaw > 0
        ? Math.floor(nextMilestoneRaw)
        : null;

    const daysToNextRaw = obj["daysToNext"];
    const daysToNext =
      typeof daysToNextRaw === "number" && Number.isFinite(daysToNextRaw) && daysToNextRaw >= 0
        ? Math.floor(daysToNextRaw)
        : null;

    return {
      dateIST:       obj["dateIST"],
      streak:        toNonNegInt(obj["streak"], 0),
      bestStreak:    toNonNegInt(obj["bestStreak"], 0),
      todayStatus,
      nextMilestone,
      daysToNext,
      updatedAtMs:   toNonNegInt(obj["updatedAtMs"], 0),
    };
  } catch {
    return null;
  }
}

export function selectWidgetState(
  snapshot: WidgetSnapshot | null | undefined,
  todayIST: string,
): WidgetViewState {
  if (!snapshot) {
    return {
      kind:       "empty",
      streak:     null,
      bestStreak: null,
      dimmed:     true,
      dotColor:   COLOR_MUTED,
      statusText: "Open Forge to start",
      badgeLine:  null,
    };
  }

  // STALE RULE: snapshot belongs to a previous IST day -> never claim "Done today"
  if (snapshot.dateIST !== todayIST) {
    return {
      kind:       "stale",
      streak:     toNonNegInt(snapshot.streak, 0),
      bestStreak: toNonNegInt(snapshot.bestStreak, 0),
      dimmed:     true,
      dotColor:   COLOR_MUTED,
      statusText: "Open Forge",
      badgeLine:  null,
    };
  }

  const streak = toNonNegInt(snapshot.streak, 0);
  const bestStreak = toNonNegInt(snapshot.bestStreak, 0);

  const badgeLine =
    snapshot.nextMilestone !== null &&
    snapshot.nextMilestone > 0 &&
    snapshot.daysToNext !== null &&
    snapshot.daysToNext >= 1 &&
    snapshot.daysToNext <= 10
      ? `${snapshot.daysToNext} ${snapshot.daysToNext === 1 ? "day" : "days"} to ${snapshot.nextMilestone}-day badge`
      : null;

  switch (snapshot.todayStatus) {
    case "rest":
      return {
        kind:       "rest",
        streak,
        bestStreak,
        dimmed:     false,
        dotColor:   COLOR_REST,
        statusText: "Rest day",
        badgeLine,
      };
    case "completed":
      return {
        kind:       "completed",
        streak,
        bestStreak,
        dimmed:     false,
        dotColor:   COLOR_COMPLETED,
        statusText: "Done today",
        badgeLine,
      };
    case "started":
      return {
        kind:       "started",
        streak,
        bestStreak,
        dimmed:     false,
        dotColor:   COLOR_ACCENT,
        statusText: "Workout started",
        badgeLine,
      };
    case "none":
    default:
      return {
        kind:       "pending",
        streak,
        bestStreak,
        dimmed:     false,
        dotColor:   COLOR_ACCENT,
        statusText: "Check in",
        badgeLine,
      };
  }
}
