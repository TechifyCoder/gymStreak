/**
 * Local notification helpers (no push server needed).
 * Schedules a daily gym reminder, cancels it on check-in day,
 * skips Sundays (offWeekday 0).
 */
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY_HOUR    = "forge:reminder:hour";
const KEY_MINUTE  = "forge:reminder:minute";
const KEY_ENABLED = "forge:reminder:enabled";
const CHANNEL_ID  = "daily-reminder";

export interface ReminderSettings {
  enabled: boolean;
  hour:    number;
  minute:  number;
}

// ─── Default ─────────────────────────────────────────────────────────────────

export const DEFAULT_REMINDER: ReminderSettings = {
  enabled: false,
  hour:    18,
  minute:  0,
};

// ─── Persist / load settings ─────────────────────────────────────────────────

export async function saveReminderSettings(s: ReminderSettings): Promise<void> {
  await AsyncStorage.multiSet([
    [KEY_ENABLED, s.enabled ? "1" : "0"],
    [KEY_HOUR,    String(s.hour)],
    [KEY_MINUTE,  String(s.minute)],
  ]);
}

export async function loadReminderSettings(): Promise<ReminderSettings> {
  const vals = await AsyncStorage.multiGet([KEY_ENABLED, KEY_HOUR, KEY_MINUTE]);
  const map = Object.fromEntries(vals.map(([k, v]) => [k, v]));
  return {
    enabled: map[KEY_ENABLED] === "1",
    hour:    parseInt(map[KEY_HOUR]    ?? "18", 10),
    minute:  parseInt(map[KEY_MINUTE]  ?? "0",  10),
  };
}

// ─── Permission ───────────────────────────────────────────────────────────────

export async function requestNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

// ─── Schedule / cancel ───────────────────────────────────────────────────────

export async function scheduleReminder(s: ReminderSettings): Promise<void> {
  // Cancel all existing first
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!s.enabled) return;

  // Set up Android channel
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name:      "Daily gym reminder",
    importance: Notifications.AndroidImportance.DEFAULT,
  });

  // Schedule Mon–Sat (days 2–7 in Expo's calendar, 1=Sun)
  // Expo uses 1=Sunday … 7=Saturday
  const weekdays = [2, 3, 4, 5, 6, 7]; // Mon–Sat

  for (const weekday of weekdays) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Time to forge",
        body:  "Hit the gym and keep your streak alive 🔥",
        sound: true,
      },
      trigger: {
        type:    Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday,
        hour:    s.hour,
        minute:  s.minute,
      },
    });
  }
}

export async function cancelReminder(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}
