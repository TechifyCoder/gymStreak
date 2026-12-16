/**
 * useOfflineCheckinSync — mounted once in app/(app)/_layout.tsx.
 * Triggers syncOfflineCheckins() on app start, foreground return,
 * and after any successful live API call.
 */
import { useEffect } from "react";
import { AppState } from "react-native";

import { setOnLiveSuccessHandler } from "../api/client";
import { syncOfflineCheckins } from "./offlineSync";

export function useOfflineCheckinSync(): void {
  useEffect(() => {
    void syncOfflineCheckins();

    setOnLiveSuccessHandler(() => {
      void syncOfflineCheckins();
    });

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void syncOfflineCheckins();
      }
    });

    return () => {
      sub.remove();
      setOnLiveSuccessHandler(() => {});
    };
  }, []);
}
