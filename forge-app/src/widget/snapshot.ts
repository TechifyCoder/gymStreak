/**
 * Widget snapshot persistence & update trigger.
 *
 * Stores ONLY numbers, status, and Asia/Kolkata date string under `widget:snapshot`.
 * Never stores auth tokens, emails, names, or GPS coordinates.
 * Every failure is swallowed so widget issues can never break the app.
 */
import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requestWidgetUpdate } from "react-native-android-widget";
import type { BadgesResponse, GymSummary } from "../types/api";
import { ForgeSmallWidget, ForgeWideWidget } from "./ForgeWidget";
import { parseWidgetSnapshot, selectWidgetState } from "./selectWidgetState";
import type { WidgetSnapshot, WidgetTodayStatus } from "./types";

export const WIDGET_SNAPSHOT_KEY = "widget:snapshot";
export const WIDGET_SMALL_NAME = "ForgeSmall";
export const WIDGET_WIDE_NAME = "ForgeWide";

const IST_TIMEZONE = "Asia/Kolkata";

export function todayDateIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
    day:      "2-digit",
  }).format(new Date());
}

export function buildWidgetSnapshot(
  summary: GymSummary,
  badges?: BadgesResponse | null,
  offlineReadyToday = false,
): WidgetSnapshot {
  const dateIST = todayDateIST();

  let todayStatus: WidgetTodayStatus;
  if (offlineReadyToday) {
    todayStatus = "completed";
  } else if (summary.todayIsRestDay) {
    todayStatus = "rest";
  } else if (
    summary.todayStatus === "started" ||
    summary.todayStatus === "completed" ||
    summary.todayStatus === "none"
  ) {
    todayStatus = summary.todayStatus;
  } else {
    todayStatus = summary.checkedInToday ? "completed" : "none";
  }

  return {
    dateIST,
    streak:        typeof summary.currentStreak === "number" ? summary.currentStreak : 0,
    bestStreak:    typeof summary.bestStreak === "number" ? summary.bestStreak : 0,
    todayStatus,
    nextMilestone: badges?.nextMilestone ?? summary.nextMilestone?.target ?? null,
    daysToNext:    badges?.daysToNext ?? summary.nextMilestone?.daysToGo ?? null,
    updatedAtMs:   Date.now(),
  };
}

export async function readWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_SNAPSHOT_KEY);
    return parseWidgetSnapshot(raw);
  } catch (err) {
    console.warn("[widget] failed to read snapshot:", String(err));
    return null;
  }
}

export async function writeSnapshot(
  summary: GymSummary | null | undefined,
  badges?: BadgesResponse | null,
  offlineReadyToday = false,
): Promise<void> {
  if (!summary) return;
  try {
    const snapshot = buildWidgetSnapshot(summary, badges, offlineReadyToday);
    await AsyncStorage.setItem(WIDGET_SNAPSHOT_KEY, JSON.stringify(snapshot));

    const viewState = selectWidgetState(snapshot, snapshot.dateIST);

    await Promise.allSettled([
      requestWidgetUpdate({
        widgetName:   WIDGET_SMALL_NAME,
        renderWidget: () => React.createElement(ForgeSmallWidget, { state: viewState }),
      }),
      requestWidgetUpdate({
        widgetName:   WIDGET_WIDE_NAME,
        renderWidget: () => React.createElement(ForgeWideWidget, { state: viewState }),
      }),
    ]);
  } catch (err) {
    console.warn("[widget] failed to write/update snapshot:", String(err));
  }
}
