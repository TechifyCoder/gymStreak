/**
 * Dark full-screen Study recording route.
 *
 * Route: app/(app)/study-session.tsx
 * - Covers CameraView completely with a pure black overlay.
 * - Keeps screen awake with expo-keep-awake for the entire session.
 * - Captures a frame at start, every 60s (drift-corrected), and one final frame on End (>10s gap).
 * - Planned time reached: vibrates once and switches to "Planned time done" + "+mm:ss extra".
 * - Pauses on AppState background; never counts gap time.
 * - Auto-stops and saves below 8% battery (not charging) or at the 6-hour cap.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Pressable,
  StatusBar,
  StyleSheet,
  Vibration,
  View,
} from "react-native";
import { CameraView } from "expo-camera";
import * as Battery from "expo-battery";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { AppText } from "../../src/components/AppText";
import {
  MAX_STUDY_RECORDING_SECONDS,
  StudyRecorder,
  type PendingStudySession,
} from "../../src/study/recorder";
import { formatCompactTimer, formatHhMmSs } from "../../src/study/studyGoalUtils";
import { StudyResultView } from "../../src/study/StudyResultView";
import { syncPendingSessions } from "../../src/study/sync";
import { celebrateStudyBadges } from "../../src/study/useStudySync";
import { theme } from "../../src/theme";

const KEEP_AWAKE_TAG = "forge-study-session";
const LOW_BATTERY_STOP_LEVEL = 0.08;
const END_BUTTON_VISIBLE_MS = 5_000;
const SHORT_SESSION_WARN_SECONDS = 5 * 60;

type StopReason = "user" | "battery" | "max_time";

function parsePlannedSeconds(raw: string | string[] | undefined): number | null {
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export default function StudySessionScreen() {
  const params = useLocalSearchParams<{ plannedSeconds?: string }>();
  const plannedSeconds = parsePlannedSeconds(params.plannedSeconds);

  const cameraRef = useRef<CameraView>(null);
  const recorderRef = useRef<StudyRecorder | null>(null);
  const startedRef = useRef(false);
  const finishedRef = useRef(false);
  const vibratedPlannedRef = useRef(false);
  const hideEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [frameCount, setFrameCount] = useState(0);
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [showEndBtn, setShowEndBtn] = useState(false);
  const [paused, setPaused] = useState(false);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === "active");
  const [result, setResult] = useState<PendingStudySession | null>(null);
  const [stopNote, setStopNote] = useState<string | undefined>(undefined);

  const finishSession = useCallback(async (reason: StopReason = "user") => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (hideEndTimerRef.current) {
      clearTimeout(hideEndTimerRef.current);
      hideEndTimerRef.current = null;
    }

    const recorder = recorderRef.current;
    if (!recorder) {
      router.replace("/(app)/");
      return;
    }

    try {
      const saved = await recorder.finish({ captureFinalFrame: reason === "user" });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (reason === "battery") {
        setStopNote("Stopped automatically because battery dropped below 8%.");
      } else if (reason === "max_time") {
        setStopNote("Stopped automatically at the 6-hour limit and saved.");
      }
      setResult(saved);
      // Sync immediately in background; celebrate any Study milestone badges awarded
      void syncPendingSessions().then((syncRes) => {
        if (syncRes.newBadges.length > 0) {
          celebrateStudyBadges(syncRes.newBadges);
        }
      });
    } catch (err) {
      console.warn("[study] failed to finish session:", String(err));
      router.replace("/(app)/");
    } finally {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    }
  }, []);

  // Keep screen awake for the entire session (always deactivate on unmount)
  useEffect(() => {
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch((err) => {
      console.warn("[study] keep-awake activate failed:", String(err));
    });

    return () => {
      recorderRef.current?.stopTimersOnly();
      if (hideEndTimerRef.current) clearTimeout(hideEndTimerRef.current);
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, []);

  // Initialize recorder once CameraView is ready
  useEffect(() => {
    if (!cameraReady || startedRef.current || finishedRef.current) return;
    startedRef.current = true;

    const recorder = new StudyRecorder(
      {
        captureFrame: async () => {
          if (!cameraRef.current) return null;
          const pic = await cameraRef.current.takePictureAsync({
            quality:        0.3,
            skipProcessing: true,
            exif:           false,
            shutterSound:   false,
          });
          return pic ?? null;
        },
        onUpdate: (session, sec) => {
          setFrameCount(session.frames.length);
          setElapsedSec(sec);
        },
      },
      undefined,
      plannedSeconds,
    );
    recorderRef.current = recorder;
    void recorder.start();
  }, [cameraReady, plannedSeconds]);

  // 1-second display timer while actively recording + 6h auto-stop cap
  useEffect(() => {
    if (paused || result) return;
    const interval = setInterval(() => {
      if (recorderRef.current) {
        const sec = recorderRef.current.getActiveElapsedSeconds();
        setElapsedSec(sec);
        if (sec >= MAX_STUDY_RECORDING_SECONDS && !finishedRef.current && startedRef.current) {
          void finishSession("max_time");
        }
      }
    }, 1_000);
    return () => clearInterval(interval);
  }, [paused, result, finishSession]);

  // Planned time reached -> vibrate once, never stop recording
  useEffect(() => {
    if (
      plannedSeconds === null ||
      plannedSeconds <= 0 ||
      paused ||
      result ||
      vibratedPlannedRef.current
    ) {
      return;
    }
    if (elapsedSec >= plannedSeconds) {
      vibratedPlannedRef.current = true;
      Vibration.vibrate([0, 300, 150, 300]);
    }
  }, [elapsedSec, plannedSeconds, paused, result]);

  // AppState pause/resume handling (gap time never counts)
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const active = nextState === "active";
      setIsAppActive(active);
      if (finishedRef.current || !recorderRef.current) return;

      if (!active) {
        setPaused(true);
        void recorderRef.current.pauseInterrupted();
      }
    });
    return () => sub.remove();
  }, []);

  // Battery monitoring + automatic safe stop below 8% when not charging
  useEffect(() => {
    if (result) return;
    let cancelled = false;

    const checkBattery = async () => {
      if (cancelled || finishedRef.current) return;
      try {
        const [level, state] = await Promise.all([
          Battery.getBatteryLevelAsync(),
          Battery.getBatteryStateAsync(),
        ]);
        if (cancelled) return;
        if (level >= 0) {
          setBatteryPct(Math.round(level * 100));
        }
        const isCharging =
          state === Battery.BatteryState.CHARGING ||
          state === Battery.BatteryState.FULL;
        if (level >= 0 && level < LOW_BATTERY_STOP_LEVEL && !isCharging && startedRef.current) {
          await finishSession("battery");
        }
      } catch (err) {
        console.warn("[study] battery poll failed:", String(err));
      }
    };

    void checkBattery();
    const timer = setInterval(() => void checkBattery(), 15_000);
    const levelSub = Battery.addBatteryLevelListener(() => { void checkBattery(); });
    const stateSub = Battery.addBatteryStateListener(() => { void checkBattery(); });

    return () => {
      cancelled = true;
      clearInterval(timer);
      levelSub.remove();
      stateSub.remove();
    };
  }, [finishSession, result]);

  const handleTapScreen = () => {
    if (paused || result) return;
    setShowEndBtn(true);
    if (hideEndTimerRef.current) clearTimeout(hideEndTimerRef.current);
    hideEndTimerRef.current = setTimeout(() => {
      setShowEndBtn(false);
    }, END_BUTTON_VISIBLE_MS);
  };

  const handleResume = () => {
    setPaused(false);
    void recorderRef.current?.resume();
  };

  const confirmEnd = () => {
    const isShort = elapsedSec < SHORT_SESSION_WARN_SECONDS;
    const message = isShort
      ? "Very short sessions add little to your goal. Your verified frames will be saved on this phone."
      : "Your verified frames will be saved on this phone.";

    Alert.alert("End study session?", message, [
      { text: "Keep studying", style: "cancel" },
      { text: "End", style: "destructive", onPress: () => void finishSession("user") },
    ]);
  };

  // Result view with time-lapse playback
  if (result) {
    return (
      <View style={styles.resultRoot}>
        <StatusBar hidden={false} barStyle="light-content" backgroundColor={theme.colors.background} />
        <StudyResultView
          session={{
            id:              result.id,
            startedAt:       result.startedAt,
            endedAt:         result.endedAt,
            verifiedSeconds: result.verifiedSeconds,
            frameCount:      result.frameCount,
            plannedSeconds:  result.plannedSeconds ?? null,
            serverFlags:     result.serverFlags,
          }}
          note={stopNote}
          primaryLabel="Done"
          onDone={() => router.replace("/(app)/")}
        />
      </View>
    );
  }

  const hasPlan = plannedSeconds !== null && plannedSeconds > 0;
  const planReached = hasPlan && elapsedSec >= plannedSeconds;
  const planRemaining = hasPlan ? Math.max(0, plannedSeconds - elapsedSec) : 0;
  const planExtra = hasPlan ? Math.max(0, elapsedSec - plannedSeconds) : 0;
  const planProgress = hasPlan
    ? Math.max(0, Math.min(elapsedSec / plannedSeconds, 1))
    : 0;

  return (
    <View style={styles.root}>
      <StatusBar hidden />

      {/* CameraView mounted behind an opaque pure-black cover */}
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        animateShutter={false}
        active={isAppActive && !paused}
        onCameraReady={() => setCameraReady(true)}
      />

      {/* Opaque black screen cover — tap anywhere to reveal End for 5s */}
      <Pressable style={styles.blackCover} onPress={handleTapScreen}>
        {paused ? (
          <View style={styles.pausedWrap}>
            <AppText variant="title" color={theme.colors.text} style={styles.centerText}>
              Session paused because the app was in the background
            </AppText>
            <AppText variant="caption" color={theme.colors.textMuted} style={styles.centerText}>
              Time while away was not counted.
            </AppText>
            <View style={styles.pausedBtns}>
              <Pressable style={styles.pausedFinishBtn} onPress={() => void finishSession("user")}>
                <AppText variant="bodySemiBold" color={theme.colors.textMuted}>
                  Finish
                </AppText>
              </Pressable>
              <Pressable style={styles.pausedResumeBtn} onPress={handleResume}>
                <AppText variant="bodySemiBold" color={theme.colors.background}>
                  Resume
                </AppText>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.dimCenter}>
            {hasPlan ? (
              planReached ? (
                <>
                  <AppText style={styles.dimStatus} color={theme.colors.success}>
                    Planned time done
                  </AppText>
                  <AppText style={styles.dimExtra}>
                    +{formatCompactTimer(planExtra)} extra
                  </AppText>
                </>
              ) : (
                <>
                  <AppText style={styles.dimTimer}>
                    {formatCompactTimer(planRemaining)} left
                  </AppText>
                  <View style={styles.planTrack}>
                    <View style={[styles.planFill, { width: `${Math.round(planProgress * 100)}%` }]} />
                  </View>
                </>
              )
            ) : (
              <AppText style={styles.dimTimer}>
                {formatHhMmSs(elapsedSec)}
              </AppText>
            )}
            <AppText style={styles.dimMeta}>
              Frames saved: {frameCount}
            </AppText>
            <AppText style={styles.dimMeta}>
              {batteryPct !== null ? `Battery: ${batteryPct}%` : "Battery: --"}
            </AppText>
          </View>
        )}

        {showEndBtn && !paused && (
          <Pressable style={styles.endBtn} onPress={confirmEnd}>
            <AppText variant="bodySemiBold" color={theme.colors.danger}>
              End
            </AppText>
          </Pressable>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: "#000000",
  },
  blackCover: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000000",
    alignItems:      "center",
    justifyContent:  "center",
    padding:         theme.screenPadding,
  },
  dimCenter: {
    alignItems: "center",
    gap:        10,
  },
  dimTimer: {
    fontFamily:  theme.fonts.headingSemi,
    fontSize:    44,
    color:       theme.colors.textFaint,
    fontVariant: ["tabular-nums"],
  },
  dimStatus: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   16,
    opacity:    0.85,
  },
  dimExtra: {
    fontFamily:  theme.fonts.headingSemi,
    fontSize:    40,
    color:       theme.colors.success,
    opacity:     0.85,
    fontVariant: ["tabular-nums"],
  },
  planTrack: {
    width:           200,
    height:          3,
    borderRadius:    2,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
    marginVertical:  4,
  },
  planFill: {
    height:          "100%",
    backgroundColor: theme.colors.accent,
    opacity:         0.6,
  },
  dimMeta: {
    fontFamily:  theme.fonts.body,
    fontSize:    14,
    color:       theme.colors.textFaint,
    opacity:     0.75,
    fontVariant: ["tabular-nums"],
  },
  endBtn: {
    position:          "absolute",
    bottom:            48,
    paddingHorizontal: 36,
    paddingVertical:   14,
    borderRadius:      theme.radius.lg,
    borderWidth:       1,
    borderColor:       theme.colors.missedLine,
    backgroundColor:   theme.colors.surface,
  },
  pausedWrap: {
    alignItems: "center",
    gap:        14,
    maxWidth:   320,
  },
  pausedBtns: {
    flexDirection: "row",
    gap:           12,
    width:         "100%",
    marginTop:     8,
  },
  pausedFinishBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    backgroundColor: theme.colors.surfaceRaised,
    alignItems:      "center",
  },
  pausedResumeBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.accent,
    alignItems:      "center",
  },
  resultRoot: {
    flex:            1,
    backgroundColor: theme.colors.background,
  },
  centerText: {
    textAlign:  "center",
    lineHeight: 22,
  },
});
