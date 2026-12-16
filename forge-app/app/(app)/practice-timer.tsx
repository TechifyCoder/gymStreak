/**
 * Practice timer route — plain countdown/count-up timer with NO camera.
 *
 * Route: app/(app)/practice-timer.tsx
 * - Never requests camera permission.
 * - Never writes to study:active or study:pending, never syncs, never adds to progress.
 * - Uses the same planner chips, keeps the screen awake while running, and vibrates when done.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StatusBar, StyleSheet, Vibration, View } from "react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { TimerOff, X } from "lucide-react-native";

import { AppText } from "../../src/components/AppText";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { SecondaryButton } from "../../src/components/SecondaryButton";
import {
  formatCompactTimer,
  formatHhMmSs,
  getPlannerOptions,
} from "../../src/study/studyGoalUtils";
import { theme } from "../../src/theme";

const PRACTICE_KEEP_AWAKE_TAG = "forge-practice-timer";

export default function PracticeTimerScreen() {
  const options = useMemo(() => getPlannerOptions(__DEV__), []);
  const [selectedMinutes, setSelectedMinutes] = useState<number | null>(25);
  const [phase, setPhase] = useState<"idle" | "running" | "paused" | "done">("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const vibratedRef = useRef(false);

  const plannedSec = selectedMinutes === null ? null : selectedMinutes * 60;

  // Keep screen awake strictly while timer is running
  useEffect(() => {
    if (phase === "running") {
      void activateKeepAwakeAsync(PRACTICE_KEEP_AWAKE_TAG).catch(() => {});
    } else {
      void deactivateKeepAwake(PRACTICE_KEEP_AWAKE_TAG).catch(() => {});
    }
    return () => {
      void deactivateKeepAwake(PRACTICE_KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [phase]);

  // 1-second tick while running
  useEffect(() => {
    if (phase !== "running") return;
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1_000);
    return () => clearInterval(interval);
  }, [phase]);

  // Vibrate once when countdown completes
  useEffect(() => {
    if (phase !== "running" || plannedSec === null) return;
    if (elapsedSec >= plannedSec && !vibratedRef.current) {
      vibratedRef.current = true;
      Vibration.vibrate([0, 300, 150, 300]);
      setPhase("done");
    }
  }, [elapsedSec, phase, plannedSec]);

  const handleStart = () => {
    vibratedRef.current = false;
    setElapsedSec(0);
    setPhase("running");
  };

  const handleReset = () => {
    vibratedRef.current = false;
    setElapsedSec(0);
    setPhase("idle");
  };

  const remainingSec = plannedSec !== null ? Math.max(0, plannedSec - elapsedSec) : 0;
  const progress =
    plannedSec !== null && plannedSec > 0
      ? Math.max(0, Math.min(elapsedSec / plannedSec, 1))
      : 0;

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />

      <View style={styles.header}>
        <View style={styles.badge}>
          <TimerOff size={14} color={theme.colors.textMuted} strokeWidth={1.75} />
          <AppText style={styles.badgeText} color={theme.colors.textMuted}>
            Not counted for your streak
          </AppText>
        </View>
        <Pressable
          style={styles.closeBtn}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close practice timer"
        >
          <X size={20} color={theme.colors.text} strokeWidth={1.75} />
        </Pressable>
      </View>

      {phase === "idle" ? (
        <View style={styles.idleBody}>
          <AppText variant="title" style={styles.centerText}>
            Practice timer
          </AppText>
          <AppText style={styles.subText} color={theme.colors.textMuted}>
            Start a camera session to count it.
          </AppText>

          <View style={styles.chipGrid}>
            {options.map((opt) => {
              const active = selectedMinutes === opt.minutes;
              return (
                <Pressable
                  key={opt.label}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedMinutes(opt.minutes)}
                >
                  <AppText
                    style={styles.chipText}
                    color={active ? theme.colors.accent : theme.colors.text}
                  >
                    {opt.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actionWrap}>
            <PrimaryButton onPress={handleStart}>Start timer</PrimaryButton>
          </View>
        </View>
      ) : (
        <View style={styles.activeBody}>
          {phase === "done" ? (
            <>
              <AppText variant="title" color={theme.colors.success} style={styles.centerText}>
                Time's up
              </AppText>
              <AppText style={styles.bigTimer} color={theme.colors.success}>
                00:00
              </AppText>
            </>
          ) : plannedSec !== null ? (
            <>
              <AppText style={styles.bigTimer} color={theme.colors.text}>
                {formatCompactTimer(remainingSec)}
              </AppText>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.round(progress * 100)}%` }]} />
              </View>
            </>
          ) : (
            <AppText style={styles.bigTimer} color={theme.colors.text}>
              {formatHhMmSs(elapsedSec)}
            </AppText>
          )}

          <AppText style={styles.subText} color={theme.colors.textMuted}>
            Start a camera session to count it.
          </AppText>

          <View style={styles.btnCol}>
            {phase === "done" ? (
              <>
                <PrimaryButton onPress={handleReset}>Restart</PrimaryButton>
                <SecondaryButton onPress={() => router.back()}>Done</SecondaryButton>
              </>
            ) : (
              <>
                <PrimaryButton
                  onPress={() => setPhase((p) => (p === "running" ? "paused" : "running"))}
                >
                  {phase === "running" ? "Pause" : "Resume"}
                </PrimaryButton>
                <SecondaryButton onPress={handleReset}>Reset</SecondaryButton>
              </>
            )}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.screenPadding,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  badge: {
    flexDirection:     "row",
    alignItems:        "center",
    gap:               6,
    paddingHorizontal: 12,
    paddingVertical:   6,
    borderRadius:      theme.radius.full,
    backgroundColor:   theme.colors.surface,
    borderWidth:       1,
    borderColor:       theme.colors.border,
  },
  badgeText: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.caption,
  },
  closeBtn: {
    width:          40,
    height:         40,
    alignItems:     "center",
    justifyContent: "center",
  },
  idleBody: {
    flex:           1,
    justifyContent: "center",
    gap:            16,
  },
  activeBody: {
    flex:           1,
    alignItems:     "center",
    justifyContent: "center",
    gap:            16,
  },
  centerText: {
    textAlign: "center",
  },
  subText: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.captionLg,
    textAlign:  "center",
  },
  chipGrid: {
    flexDirection: "row",
    flexWrap:      "wrap",
    gap:           8,
    marginTop:     8,
  },
  chip: {
    minWidth:          "30%",
    flexGrow:          1,
    minHeight:         46,
    borderRadius:      theme.radius.md,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    backgroundColor:   theme.colors.surface,
    alignItems:        "center",
    justifyContent:    "center",
    paddingHorizontal: 12,
  },
  chipActive: {
    borderColor:     theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  chipText: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.body,
    fontVariant: ["tabular-nums"],
  },
  actionWrap: {
    marginTop: 8,
  },
  bigTimer: {
    fontFamily:  theme.fonts.headingSemi,
    fontSize:    56,
    fontVariant: ["tabular-nums"],
  },
  track: {
    width:           220,
    height:          5,
    borderRadius:    3,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  fill: {
    height:          "100%",
    backgroundColor: theme.colors.accent,
  },
  btnCol: {
    width:     "100%",
    gap:       10,
    marginTop: 12,
  },
});
