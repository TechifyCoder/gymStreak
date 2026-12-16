/**
 * useStudySync — mounted once in app/(app)/_layout.tsx.
 * - Cleans up old frame folders (>14 days, synced/rejected only) on app start.
 * - Syncs pending sessions on app open and on AppState foreground return.
 * - Shows the existing milestone celebration modal with habit='Study' on new badges.
 */
import { useEffect } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";
import { cleanupOldStudyFrames, syncPendingSessions } from "./sync";

export function celebrateStudyBadges(newBadges: number[]): void {
  if (!Array.isArray(newBadges) || newBadges.length === 0) return;
  const highest = Math.max(...newBadges);
  router.push({
    pathname: "/(app)/milestone",
    params: {
      n:      String(highest),
      habit:  "Study",
      unseen: newBadges.join(","),
    },
  });
}

export function useStudySync(): void {
  useEffect(() => {
    void (async () => {
      await cleanupOldStudyFrames();
      const res = await syncPendingSessions();
      celebrateStudyBadges(res.newBadges);
    })();

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      void syncPendingSessions().then((res) => {
        celebrateStudyBadges(res.newBadges);
      });
    });

    return () => sub.remove();
  }, []);
}
