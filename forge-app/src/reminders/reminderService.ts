/**
 * Single reminder service for Forge (replaces src/lib/notifications.ts).
 *
 * - Stores settings in AsyncStorage key `reminder:settings` (default: enabled, 18:00).
 * - Migrates legacy keys (`forge:reminder:*`) once if present.
 * - Uses one-shot DATE triggers for today, today+1, today+2 via planReminders().
 * - Serializes syncReminders() calls with a promise queue and dedupes identical snapshots.
 * - Never cancels existing reminders when snapshot is missing.
 */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  planReminders,
  planWeeklySummary,
  WEEKLY_SUMMARY_HOUR,
  WEEKLY_SUMMARY_MINUTE,
} from "./planReminders";
import type { ReminderMissOutcome } from "./buildReminderContent";
import type { BadgesResponse, GymHabit, GymSummary, StatsResponse, TodayCheckinStatus } from "../types/api";

// ─── Constants ────────────────────────────────────────────────────────────────

export const REMINDER_CHANNEL_ID = "daily-reminder";
export const REMINDER_SETTINGS_KEY = "reminder:settings";
export const WEEKLY_SUMMARY_ID_PREFIX = "forge-weekly-";
export const COMPLETE_REMINDER_ID_PREFIX = "forge-complete-";

// Legacy keys from earlier phase (migrated once and deleted)
const LEGACY_KEY_ENABLED = "forge:reminder:enabled";
const LEGACY_KEY_HOUR = "forge:reminder:hour";
const LEGACY_KEY_MINUTE = "forge:reminder:minute";

const IST_TIMEZONE = "Asia/Kolkata";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ReminderSettings {
  enabled:              boolean;
  hour:                 number;
  minute:               number;
  weeklySummaryEnabled: boolean;
}

export interface WeeklySummarySnapshot {
  done:       number;
  scheduled:  number;
  streak:     number;
  bestStreak: number;
}

export interface ReminderSnapshot {
  checkedInToday:   boolean;
  streak?:          number | null;
  bestStreak?:      number | null;
  graceRemaining?:  number | null;
  todayMissOutcome?: ReminderMissOutcome;
  nextMilestone?:   number | null;
  daysToNext?:      number | null;
  todayIsRestDay?:  boolean;
  offWeekdays?:     number[];
  todayDateIST:     string;
  todayStatus?:     TodayCheckinStatus;
  canCompleteAt?:   string | null;
  weeklySummary?:   WeeklySummarySnapshot | null;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled:              true,
  hour:                 18,
  minute:               0,
  weeklySummaryEnabled: true,
};

// ─── Date helper (Asia/Kolkata) ───────────────────────────────────────────────

export function formatDateIST(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
    day:      "2-digit",
  }).format(date);
}

function weekdayIST(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const midday = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 6, 30, 0));
  const label =
    new Intl.DateTimeFormat("en-US", { timeZone: IST_TIMEZONE, weekday: "short" })
      .formatToParts(midday)
      .find((p) => p.type === "weekday")?.value ?? "Sun";
  const map: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return map[label] ?? 0;
}

/**
 * Builds a ReminderSnapshot from cached/fresh React Query payloads.
 * Returns null if summary is missing so existing scheduled reminders are preserved.
 */
export function buildReminderSnapshot(
  summary: GymSummary | undefined | null,
  badges?: BadgesResponse | null,
  habit?: GymHabit | null,
  stats?: StatsResponse | null,
  offlineCompletedToday = false,
): ReminderSnapshot | null {
  if (!summary) return null;

  // Prefer server date from week strip when unambiguous, else format current IST date
  const serverTodayStatus: TodayCheckinStatus =
    summary.todayStatus ?? (summary.checkedInToday ? "completed" : "none");
  const todayStatus: TodayCheckinStatus =
    offlineCompletedToday ? "completed" : serverTodayStatus;
  const isCompletedToday = todayStatus === "completed";

  const todayEntry = summary.week?.find((d) => d.status === "today")?.date;
  const doneTodayEntry = isCompletedToday
    ? [...(summary.week ?? [])].reverse().find((d) => d.status === "done")?.date
    : undefined;
  const todayDateIST = todayEntry ?? doneTodayEntry ?? formatDateIST(new Date());

  const offWeekdays = [...(habit?.offWeekdays ?? [0])];
  if (summary.todayIsRestDay) {
    const todayWd = weekdayIST(todayDateIST);
    if (!offWeekdays.includes(todayWd)) offWeekdays.push(todayWd);
  }

  const weeklySummary: WeeklySummarySnapshot | null = stats
    ? {
        done:       stats.thisWeek.done,
        scheduled:  stats.thisWeek.scheduled,
        streak:     stats.currentStreak,
        bestStreak: stats.bestStreak,
      }
    : null;

  return {
    checkedInToday:   isCompletedToday,
    streak:           summary.currentStreak,
    bestStreak:       summary.bestStreak,
    graceRemaining:   summary.graceRemainingThisMonth ?? null,
    todayMissOutcome: summary.todayMissOutcome ?? null,
    nextMilestone:    badges?.nextMilestone ?? summary.nextMilestone?.target ?? null,
    daysToNext:       badges?.daysToNext ?? summary.nextMilestone?.daysToGo ?? null,
    todayIsRestDay:   summary.todayIsRestDay,
    offWeekdays,
    todayDateIST,
    todayStatus,
    canCompleteAt:    summary.canCompleteAt ?? null,
    weeklySummary,
  };
}

// ─── Android channel ──────────────────────────────────────────────────────────

export async function ensureReminderChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name:       "Daily reminder",
      importance: Notifications.AndroidImportance.HIGH,
    });
  } catch (err) {
    console.warn("[reminders] channel setup error:", String(err));
  }
}

// ─── Permission ───────────────────────────────────────────────────────────────

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    await ensureReminderChannel();

    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;

    const requested = await Notifications.requestPermissionsAsync();
    console.warn("[reminders] permission status:", requested.status);
    return requested.granted;
  } catch (err) {
    console.warn("[reminders] permission error:", String(err));
    return false;
  }
}

// ─── Settings persistence (with one-time legacy migration) ────────────────────

function normalizeSettings(raw: Partial<ReminderSettings>): ReminderSettings {
  const enabled =
    typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_REMINDER_SETTINGS.enabled;
  const hour =
    typeof raw.hour === "number" && Number.isInteger(raw.hour) && raw.hour >= 0 && raw.hour <= 23
      ? raw.hour
      : DEFAULT_REMINDER_SETTINGS.hour;
  const minute =
    typeof raw.minute === "number" && Number.isInteger(raw.minute) && raw.minute >= 0 && raw.minute <= 59
      ? raw.minute
      : DEFAULT_REMINDER_SETTINGS.minute;
  const weeklySummaryEnabled =
    typeof raw.weeklySummaryEnabled === "boolean"
      ? raw.weeklySummaryEnabled
      : DEFAULT_REMINDER_SETTINGS.weeklySummaryEnabled;
  return { enabled, hour, minute, weeklySummaryEnabled };
}

export async function loadReminderSettings(): Promise<ReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(REMINDER_SETTINGS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
      return normalizeSettings(parsed);
    }

    // Check legacy keys from earlier phase and migrate once
    const legacy = await AsyncStorage.multiGet([
      LEGACY_KEY_ENABLED,
      LEGACY_KEY_HOUR,
      LEGACY_KEY_MINUTE,
    ]);
    const map = Object.fromEntries(legacy.map(([k, v]) => [k, v]));
    const hasLegacy =
      map[LEGACY_KEY_ENABLED] !== null ||
      map[LEGACY_KEY_HOUR] !== null ||
      map[LEGACY_KEY_MINUTE] !== null;

    if (hasLegacy) {
      const migrated = normalizeSettings({
        enabled:
          map[LEGACY_KEY_ENABLED] !== null
            ? map[LEGACY_KEY_ENABLED] === "1"
            : DEFAULT_REMINDER_SETTINGS.enabled,
        hour:   map[LEGACY_KEY_HOUR] !== null ? parseInt(map[LEGACY_KEY_HOUR]!, 10) : undefined,
        minute: map[LEGACY_KEY_MINUTE] !== null ? parseInt(map[LEGACY_KEY_MINUTE]!, 10) : undefined,
      });
      await AsyncStorage.setItem(REMINDER_SETTINGS_KEY, JSON.stringify(migrated));
      await AsyncStorage.multiRemove([
        LEGACY_KEY_ENABLED,
        LEGACY_KEY_HOUR,
        LEGACY_KEY_MINUTE,
      ]);
      console.warn("[reminders] migrated legacy settings");
      return migrated;
    }
  } catch (err) {
    console.warn("[reminders] failed to load settings:", String(err));
  }

  return { ...DEFAULT_REMINDER_SETTINGS };
}

let lastSnapshotSignature: string | null = null;

export async function saveReminderSettings(settings: ReminderSettings): Promise<void> {
  const normalized = normalizeSettings(settings);
  await AsyncStorage.setItem(REMINDER_SETTINGS_KEY, JSON.stringify(normalized));
  // Ensure next sync reapplies with updated settings
  lastSnapshotSignature = null;
}

export async function cancelAllReminders(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  lastSnapshotSignature = null;
}

// ─── Serialized reminder sync queue ───────────────────────────────────────────

let syncQueue: Promise<void> = Promise.resolve();

function buildSignature(
  settings: ReminderSettings,
  permGranted: boolean,
  snapshot: ReminderSnapshot,
  todayCutoffPassed: boolean,
  weeklyCutoffPassed: boolean,
): string {
  return JSON.stringify({
    settings,
    permGranted,
    todayCutoffPassed,
    weeklyCutoffPassed,
    snapshot,
  });
}

async function cancelNonWeeklyNotifications(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const item of scheduled) {
    if (!item.identifier.startsWith(WEEKLY_SUMMARY_ID_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
  }
}

export function syncReminders(
  snapshot: ReminderSnapshot | null | undefined,
  options: { force?: boolean } = {},
): Promise<void> {
  const run = async () => {
    try {
      // Missing snapshot: keep whatever is already scheduled!
      if (!snapshot) {
        return;
      }

      const settings = await loadReminderSettings();
      const perm = await Notifications.getPermissionsAsync();

      if (!perm.granted || !settings.enabled) {
        const disabledSig = buildSignature(settings, perm.granted, snapshot, true, true);
        if (!options.force && lastSnapshotSignature === disabledSig) {
          return;
        }
        await Notifications.cancelAllScheduledNotificationsAsync();
        lastSnapshotSignature = disabledSig;
        console.warn("[reminders] scheduled 0");
        return;
      }

      const now = new Date();
      const [y, m, d] = snapshot.todayDateIST.split("-").map(Number);
      const todayFireAt = new Date(
        y ?? now.getFullYear(),
        (m ?? now.getMonth() + 1) - 1,
        d ?? now.getDate(),
        settings.hour,
        settings.minute,
        0,
        0,
      );
      const todayCutoffPassed = todayFireAt.getTime() <= now.getTime() + 60_000;
      const weeklyTodayFireAt = new Date(
        y ?? now.getFullYear(),
        (m ?? now.getMonth() + 1) - 1,
        d ?? now.getDate(),
        WEEKLY_SUMMARY_HOUR,
        WEEKLY_SUMMARY_MINUTE,
        0,
        0,
      );
      const weeklyCutoffPassed = weeklyTodayFireAt.getTime() <= now.getTime() + 60_000;

      const sig = buildSignature(settings, true, snapshot, todayCutoffPassed, weeklyCutoffPassed);
      if (!options.force && lastSnapshotSignature === sig) {
        return;
      }

      await ensureReminderChannel();

      // If stats did not load yet (or failed) and weekly summary is still enabled,
      // preserve any existing forge-weekly-* notification without canceling or rescheduling it.
      const hasWeeklyData = snapshot.weeklySummary != null;
      const preserveWeekly = !hasWeeklyData && settings.weeklySummaryEnabled;

      if (preserveWeekly) {
        await cancelNonWeeklyNotifications();
      } else {
        await Notifications.cancelAllScheduledNotificationsAsync();
      }

      const planned = planReminders({
        now,
        time: { hour: settings.hour, minute: settings.minute },
        checkedInToday:   (snapshot.todayStatus ?? (snapshot.checkedInToday ? "completed" : "none")) === "completed",
        streak:           snapshot.streak,
        bestStreak:       snapshot.bestStreak,
        graceRemaining:   snapshot.graceRemaining,
        todayMissOutcome: snapshot.todayMissOutcome,
        nextMilestone:    snapshot.nextMilestone,
        daysToNext:       snapshot.daysToNext,
        offWeekdays:      snapshot.offWeekdays,
        todayDateIST:     snapshot.todayDateIST,
      });

      // Schedule one-shot "Workout time done" alert when todayStatus is 'started'
      if (snapshot.todayStatus === "started" && snapshot.canCompleteAt) {
        const completeAt = new Date(snapshot.canCompleteAt);
        if (Number.isFinite(completeAt.getTime()) && completeAt.getTime() > now.getTime() + 1_000) {
          planned.push({
            id: `${COMPLETE_REMINDER_ID_PREFIX}${snapshot.todayDateIST}`,
            fireAt: completeAt,
            content: {
              title: "Workout time done",
              body:  "Tap to complete today's check-in.",
            },
          });
        }
      }

      if (hasWeeklyData && settings.weeklySummaryEnabled && snapshot.weeklySummary) {
        planned.push(
          planWeeklySummary({
            now,
            todayDateIST: snapshot.todayDateIST,
            offWeekdays:  snapshot.offWeekdays,
            done:         snapshot.weeklySummary.done,
            scheduled:    snapshot.weeklySummary.scheduled,
            streak:       snapshot.weeklySummary.streak,
            bestStreak:   snapshot.weeklySummary.bestStreak,
          }),
        );
      }

      for (const item of planned) {
        await Notifications.scheduleNotificationAsync({
          identifier: item.id,
          content: {
            title: item.content.title,
            body:  item.content.body,
            sound: true,
          },
          trigger: {
            type:      Notifications.SchedulableTriggerInputTypes.DATE,
            date:      item.fireAt,
            channelId: REMINDER_CHANNEL_ID,
          },
        });
      }

      lastSnapshotSignature = sig;
      console.warn(`[reminders] scheduled ${planned.length}`);
    } catch (err) {
      console.warn("[reminders] sync error:", String(err));
    }
  };

  syncQueue = syncQueue.then(run, run);
  return syncQueue;
}
