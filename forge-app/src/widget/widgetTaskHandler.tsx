/**
 * Android widget background task handler.
 *
 * Reads `widget:snapshot` from AsyncStorage only — zero network calls.
 * Missing or corrupted JSON safely renders the empty state.
 */
import React from "react";
import type { WidgetTaskHandlerProps } from "react-native-android-widget";
import { ForgeSmallWidget, ForgeWideWidget } from "./ForgeWidget";
import { selectWidgetState } from "./selectWidgetState";
import {
  WIDGET_SMALL_NAME,
  WIDGET_WIDE_NAME,
  readWidgetSnapshot,
  todayDateIST,
} from "./snapshot";

export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  const { widgetInfo, widgetAction, renderWidget } = props;

  if (
    widgetAction !== "WIDGET_ADDED" &&
    widgetAction !== "WIDGET_UPDATE" &&
    widgetAction !== "WIDGET_RESIZED"
  ) {
    return;
  }

  try {
    const snapshot = await readWidgetSnapshot();
    const state = selectWidgetState(snapshot, todayDateIST());

    if (widgetInfo.widgetName === WIDGET_SMALL_NAME) {
      renderWidget(<ForgeSmallWidget state={state} />);
    } else if (widgetInfo.widgetName === WIDGET_WIDE_NAME) {
      renderWidget(<ForgeWideWidget state={state} />);
    }
  } catch (err) {
    console.warn("[widget] task handler error:", String(err));
    const fallback = selectWidgetState(null, todayDateIST());
    if (widgetInfo.widgetName === WIDGET_SMALL_NAME) {
      renderWidget(<ForgeSmallWidget state={fallback} />);
    } else if (widgetInfo.widgetName === WIDGET_WIDE_NAME) {
      renderWidget(<ForgeWideWidget state={fallback} />);
    }
  }
}
