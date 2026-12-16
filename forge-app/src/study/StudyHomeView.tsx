/**
 * StudyHomeView — clean 4-block layout mirroring Gym Home:
 *   1. Streak hero (big number + flame + Best streak in green)
 *   2. Study start card (today verified vs 30m goal + progress bar + Start studying)
 *   3. Compact Badge row (latest earned or next milestone -> opens Badges on Study)
 *   4. Week strip (7 day dots)
 * Crash recovery card shows above only when `study:active` exists.
 * History list + frame storage MB + grace info live cleanly in the bottom icon row.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  AlertTriangle,
  Calendar,
  Flame,
  History,
  Share2,
  Shield,
  Trash2,
  WifiOff,
  X,
} from "lucide-react-native";

import { BADGE_MILESTONES, getBadgeInfo } from "../badges/badgeCatalog";
import { HomeBadgeRow } from "../badges/HomeBadgeRow";
import { pickHomeBadge, type EarnedBadgeRef } from "../badges/pickHomeBadge";
import { AppText } from "../components/AppText";
import { SecondaryButton } from "../components/SecondaryButton";
import { StreakShareModal } from "../components/StreakShareModal";
import { WeekStrip } from "../components/WeekStrip";
import { FREE_PASS_EXPLANATION, freePassRemainingLine } from "../copy/insights";
import { theme } from "../theme";
import {
  STUDY_DAILY_GOAL_MINUTES,
  deleteSessionFrames,
  discardUnfinishedSession,
  finishUnfinishedSession,
  getTotalStudyStorageBytes,
  loadActiveSession,
  loadPendingSessions,
  todayDateIST,
  type ActiveStudySession,
  type PendingStudySession,
} from "./recorder";
import { computeStudyInsights } from "./computeStudyInsights";
import { StudyChecklistModal } from "./StudyChecklistModal";
import { StudyGoalCard } from "./StudyGoalCard";
import { StudyGoalModal } from "./StudyGoalModal";
import { computeExtraSeconds, formatGoalDuration } from "./studyGoalUtils";
import { StudyInsightsCard } from "./StudyInsightsCard";
import { StudyPlannerModal } from "./StudyPlannerModal";
import { StudyProgressCard, type TodaySessionItem } from "./StudyProgressCard";
import { StudyResultView, type StudyResultItem } from "./StudyResultView";
import { syncPendingSessions } from "./sync";
import { useStudySessions, useStudySummary } from "./useStudySummary";
import { celebrateStudyBadges } from "./useStudySync";

interface StudyHomeViewProps {
  refreshToken?: number;
}

interface MergedHistoryItem extends StudyResultItem {
  dayIst:        string;
  statusLabel:   "Synced" | "Waiting to sync" | "Not counted";
  framesDeleted: boolean;
}

const IST_TIMEZONE = "Asia/Kolkata";

function formatShortDate(dayIst: string): string {
  const [y, m, d] = dayIst.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 6, 30, 0));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    day:      "numeric",
    month:    "short",
  }).format(dt);
}

function dayIstFromIso(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year:     "numeric",
    month:    "2-digit",
    day:      "2-digit",
  }).format(dt);
}

export function StudyHomeView({ refreshToken = 0 }: StudyHomeViewProps) {
  const summaryQuery = useStudySummary();
  const sessionsQuery = useStudySessions();

  const [pending, setPending] = useState<PendingStudySession[]>([]);
  const [storageBytes, setStorageBytes] = useState(0);
  const [unfinished, setUnfinished] = useState<ActiveStudySession | null>(null);
  const [busy, setBusy] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showPlanner, setShowPlanner] = useState(false);
  const [plannedSeconds, setPlannedSeconds] = useState<number | null>(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const [showHistorySheet, setShowHistorySheet] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [selectedSession, setSelectedSession] = useState<MergedHistoryItem | null>(null);

  const refreshLocal = useCallback(async () => {
    const [pendingList, bytes, active] = await Promise.all([
      loadPendingSessions(),
      getTotalStudyStorageBytes(),
      loadActiveSession(),
    ]);
    setPending(pendingList);
    setStorageBytes(bytes);
    setUnfinished(active);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshLocal();
    }, [refreshLocal]),
  );

  useEffect(() => {
    if (refreshToken === 0) return;
    void (async () => {
      const syncRes = await syncPendingSessions();
      celebrateStudyBadges(syncRes.newBadges);
      await Promise.all([summaryQuery.refetch(), sessionsQuery.refetch(), refreshLocal()]);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken]);

  const handleFinishUnfinished = async () => {
    if (!unfinished) return;
    setBusy(true);
    try {
      const saved = await finishUnfinishedSession(unfinished);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const syncRes = await syncPendingSessions();
      celebrateStudyBadges(syncRes.newBadges);
      await refreshLocal();
      const mins = Math.floor(saved.verifiedSeconds / 60);
      Alert.alert(
        "Session saved",
        `Saved ${mins} verified ${mins === 1 ? "minute" : "minutes"} from your unfinished session.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDiscardUnfinished = () => {
    if (!unfinished) return;
    Alert.alert(
      "Discard unfinished session?",
      "This removes the saved frames from that session permanently.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                await discardUnfinishedSession(unfinished);
                await refreshLocal();
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleDeleteFramesInline = (sessionId: string) => {
    Alert.alert(
      "Delete saved frames?",
      "Frees phone storage. Your numbers and streak stay safe.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              await deleteSessionFrames(sessionId);
              await refreshLocal();
            })();
          },
        },
      ],
    );
  };

  const handleGraceInfo = () => {
    if (!summary) return;
    Alert.alert(
      "Free pass",
      `${FREE_PASS_EXPLANATION}\n\n${freePassRemainingLine(summary.graceRemainingThisMonth, summary.graceAllowance)}`,
    );
  };

  const summary = summaryQuery.data;
  const todayIST = todayDateIST();
  const goalMinutes =
    summary?.goalMinutes ??
    (summary?.goalSeconds ? Math.round(summary.goalSeconds / 60) : STUDY_DAILY_GOAL_MINUTES);
  const goalSeconds = summary?.todayGoalSeconds ?? goalMinutes * 60;
  const pendingGoal = summary?.pendingGoal ?? null;

  const isOffline = summaryQuery.isError || !summary;

  const historyItems = useMemo<MergedHistoryItem[]>(() => {
    const byId = new Map<string, MergedHistoryItem>();
    const localMap = new Map(pending.map((p) => [p.id, p]));

    for (const s of sessionsQuery.data?.sessions ?? []) {
      const local = localMap.get(s.id);
      byId.set(s.id, {
        id:              s.id,
        dayIst:          s.day_ist,
        startedAt:       s.started_at,
        endedAt:         s.ended_at,
        verifiedSeconds: s.verified_seconds,
        frameCount:      s.frame_count,
        plannedSeconds:  s.planned_seconds ?? local?.plannedSeconds ?? null,
        serverFlags:     s.flags,
        statusLabel:     "Synced",
        framesDeleted:   Boolean(local?.framesDeleted),
      });
    }

    for (const p of pending) {
      if (byId.has(p.id)) continue;
      const statusLabel: MergedHistoryItem["statusLabel"] = p.rejected
        ? "Not counted"
        : p.synced
          ? "Synced"
          : "Waiting to sync";
      byId.set(p.id, {
        id:              p.id,
        dayIst:          dayIstFromIso(p.startedAt),
        startedAt:       p.startedAt,
        endedAt:         p.endedAt,
        verifiedSeconds: p.serverVerifiedSeconds ?? p.verifiedSeconds,
        frameCount:      p.frameCount,
        plannedSeconds:  p.plannedSeconds ?? null,
        serverFlags:     p.synced ? p.serverFlags : undefined,
        statusLabel,
        framesDeleted:   Boolean(p.framesDeleted),
      });
    }

    return [...byId.values()]
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
      .slice(0, 30);
  }, [sessionsQuery.data, pending]);

  const unsyncedTodaySec = useMemo(() => {
    const serverIds = new Set((sessionsQuery.data?.sessions ?? []).map((s) => s.id));
    let total = 0;
    for (const p of pending) {
      if (p.synced || p.rejected || serverIds.has(p.id)) continue;
      if (dayIstFromIso(p.startedAt) === todayIST) {
        total += Math.max(0, p.verifiedSeconds);
      }
    }
    return total;
  }, [pending, sessionsQuery.data, todayIST]);

  const todaySessions = useMemo<TodaySessionItem[]>(() => {
    return historyItems.filter((item) => item.dayIst === todayIST);
  }, [historyItems, todayIST]);

  const serverTodaySec = summary?.todayVerifiedSeconds ?? 0;
  const displayTodaySec = serverTodaySec + unsyncedTodaySec;
  const goalMet = displayTodaySec >= goalSeconds;
  const remainingSeconds = Math.max(0, goalSeconds - displayTodaySec);

  const currentStreak = summary?.currentStreak ?? 0;
  const bestStreak = summary?.bestStreak ?? 0;

  const studyInsights = useMemo(
    () =>
      computeStudyInsights({
        sessions: sessionsQuery.data?.sessions ?? [],
        summary,
        todayIST,
      }),
    [sessionsQuery.data, summary, todayIST],
  );

  // Earned Study badges derived from server bestStreak until GET /study/badges exists
  const earnedStudyBadges = useMemo<EarnedBadgeRef[]>(() => {
    return BADGE_MILESTONES
      .filter((m) => m <= bestStreak)
      .map((m) => ({ milestone: m, earnedDate: null }));
  }, [bestStreak]);

  const pickedStudyBadge = useMemo(
    () => pickHomeBadge(earnedStudyBadges, currentStreak, "study"),
    [earnedStudyBadges, currentStreak],
  );
  const shareStudyBadge =
    pickedStudyBadge.kind === "earned"
      ? {
          milestone: pickedStudyBadge.milestone,
          name: getBadgeInfo("study", pickedStudyBadge.milestone).name,
        }
      : null;

  const storageMb = (storageBytes / (1024 * 1024)).toFixed(2);

  return (
    <View style={styles.root}>
      {/* Crash recovery banner (only when study:active exists) */}
      {unfinished && (
        <View style={styles.recoveryCard}>
          <View style={styles.recoveryHeader}>
            <AlertTriangle size={16} color={theme.colors.grace} strokeWidth={1.75} />
            <AppText style={styles.recoveryTitle} numberOfLines={2}>
              Unfinished session found ({unfinished.frames.length} frames
              {unfinished.plannedSeconds
                ? ` · ${formatGoalDuration(Math.round(unfinished.plannedSeconds / 60))} planned`
                : ""}
              )
            </AppText>
          </View>
          <View style={styles.recoveryBtns}>
            <Pressable style={styles.discardBtn} disabled={busy} onPress={handleDiscardUnfinished}>
              <AppText style={styles.smallBold} color={theme.colors.danger}>Discard</AppText>
            </Pressable>
            <Pressable
              style={styles.finishBtn}
              disabled={busy}
              onPress={() => void handleFinishUnfinished()}
            >
              <AppText style={styles.smallBold} color={theme.colors.background}>Finish</AppText>
            </Pressable>
          </View>
        </View>
      )}

      {/* Standard retry card when summary failed with no cache (never blocks offline recording) */}
      {summaryQuery.isError && !summary && (
        <View style={styles.retryCard}>
          <View style={styles.recoveryHeader}>
            <WifiOff size={16} color={theme.colors.danger} strokeWidth={1.75} />
            <AppText style={styles.smallBold} color={theme.colors.text}>
              Couldn't reach the server. You can still study offline.
            </AppText>
          </View>
          <SecondaryButton onPress={() => void summaryQuery.refetch()}>
            Try again
          </SecondaryButton>
        </View>
      )}

      {/* Block 1: Streak hero */}
      <View style={styles.heroCard}>
        <Pressable
          style={styles.shareBtn}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setShareOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Share study streak card"
        >
          <Share2 size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
        </Pressable>
        <View style={styles.streakRow}>
          <Flame size={34} color={theme.colors.accent} strokeWidth={1.75} />
          <AppText style={styles.streakNum}>{String(currentStreak)}</AppText>
        </View>
        <AppText style={styles.smallText} color={theme.colors.textMuted}>
          day streak
        </AppText>
        <AppText style={styles.smallBold} color={theme.colors.success}>
          Best streak {bestStreak}
        </AppText>
      </View>

      <StreakShareModal
        visible={shareOpen}
        habit="study"
        streak={currentStreak}
        bestStreak={bestStreak}
        latestBadge={shareStudyBadge}
        studiedTodaySeconds={displayTodaySec}
        onClose={() => setShareOpen(false)}
      />

      {/* Daily goal card */}
      <StudyGoalCard
        goalMinutes={goalMinutes}
        pendingGoal={pendingGoal}
        onChangePress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setShowGoalModal(true);
        }}
      />

      {/* Block 2: Daily progress + today's sessions + Start studying + Timer only */}
      <StudyProgressCard
        displayTodaySec={displayTodaySec}
        unsyncedTodaySec={unsyncedTodaySec}
        goalMinutes={goalMinutes}
        goalMet={goalMet}
        todaySessions={todaySessions}
        onStartPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setShowPlanner(true);
        }}
        onPracticePress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          router.push("/(app)/practice-timer");
        }}
        onSelectSession={(item) => {
          const full = historyItems.find((h) => h.id === item.id);
          if (full) setSelectedSession(full);
        }}
      />

      {/* Block 3: Compact badge row */}
      <HomeBadgeRow
        habit="study"
        earnedList={earnedStudyBadges}
        streak={currentStreak}
      />

      {/* Block 4: Week strip */}
      {summary && (
        <View style={styles.weekCard}>
          <WeekStrip week={summary.weekStatus} />
        </View>
      )}

      {/* Simple Study insights (max 2 sentences; taps through to Stats on Study) */}
      <StudyInsightsCard
        sentences={studyInsights.sentences}
        onPress={() =>
          router.push({ pathname: "/(app)/stats", params: { habit: "study" } })
        }
      />

      {/* Bottom utility icon row (Calendar + History + Grace preserved out of main flow) */}
      <View style={styles.utilRow}>
        <Pressable
          style={styles.utilBtn}
          onPress={() =>
            router.push({ pathname: "/(app)/history", params: { habit: "study" } })
          }
          accessibilityRole="button"
          accessibilityLabel="Open study streak calendar"
        >
          <Calendar size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
        </Pressable>
        <Pressable
          style={styles.utilBtn}
          onPress={() => setShowHistorySheet(true)}
          accessibilityRole="button"
          accessibilityLabel="Open study session history"
        >
          <History size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
        </Pressable>
        {summary && (
          <Pressable
            style={styles.utilBtn}
            onPress={handleGraceInfo}
            accessibilityRole="button"
            accessibilityLabel="View study grace days"
          >
            <Shield size={18} color={theme.colors.textMuted} strokeWidth={1.75} />
          </Pressable>
        )}
      </View>

      <StudyGoalModal
        visible={showGoalModal}
        initialMinutes={pendingGoal?.minutes ?? goalMinutes}
        isOffline={isOffline}
        onClose={() => setShowGoalModal(false)}
        onSaved={() => void summaryQuery.refetch()}
      />

      <StudyPlannerModal
        visible={showPlanner}
        remainingSeconds={remainingSeconds}
        goalMet={goalMet}
        onClose={() => setShowPlanner(false)}
        onContinue={(secs) => {
          setPlannedSeconds(secs);
          setShowPlanner(false);
          setShowChecklist(true);
        }}
      />

      <StudyChecklistModal
        visible={showChecklist}
        onClose={() => setShowChecklist(false)}
        onStart={() =>
          router.push({
            pathname: "/(app)/study-session",
            params: { plannedSeconds: plannedSeconds === null ? "" : String(plannedSeconds) },
          })
        }
      />

      {/* Study History sheet (last 30 sessions + frame storage MB) */}
      <Modal
        visible={showHistorySheet}
        animationType="slide"
        onRequestClose={() => setShowHistorySheet(false)}
      >
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <AppText style={styles.bodyBold}>Study History</AppText>
            <Pressable
              style={styles.closeBtn}
              onPress={() => setShowHistorySheet(false)}
              accessibilityRole="button"
              accessibilityLabel="Close study history"
            >
              <X size={20} color={theme.colors.text} strokeWidth={1.75} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.historyScroll}>
            {historyItems.length === 0 ? (
              <AppText style={styles.smallText} color={theme.colors.textMuted}>
                No study sessions recorded yet.
              </AppText>
            ) : (
              historyItems.map((item) => {
                const mins = Math.floor(item.verifiedSeconds / 60);
                const extraMin = Math.floor(
                  computeExtraSeconds(item.verifiedSeconds, item.plannedSeconds) / 60,
                );
                const statusColor =
                  item.statusLabel === "Synced"
                    ? theme.colors.success
                    : item.statusLabel === "Not counted"
                      ? theme.colors.danger
                      : theme.colors.grace;
                return (
                  <Pressable
                    key={item.id}
                    style={styles.historyRow}
                    onPress={() => {
                      setShowHistorySheet(false);
                      setSelectedSession(item);
                    }}
                  >
                    <View style={styles.historyLeft}>
                      <AppText style={styles.bodyBold}>
                        {formatShortDate(item.dayIst)} · {mins} min
                      </AppText>
                      <AppText style={styles.smallText} color={statusColor}>
                        {item.statusLabel}
                        {extraMin > 0 ? ` · extra +${extraMin} min` : ""}
                      </AppText>
                    </View>
                    {!item.framesDeleted && (
                      <Pressable
                        hitSlop={8}
                        style={styles.trashBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          handleDeleteFramesInline(item.id);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Delete frames"
                      >
                        <Trash2 size={16} color={theme.colors.textMuted} strokeWidth={1.75} />
                      </Pressable>
                    )}
                  </Pressable>
                );
              })
            )}
            <AppText style={styles.storageText} color={theme.colors.textFaint}>
              Frame storage: {storageMb} MB
            </AppText>
          </ScrollView>
        </View>
      </Modal>

      {/* Result + time-lapse player modal */}
      <Modal
        visible={selectedSession !== null}
        animationType="slide"
        onRequestClose={() => setSelectedSession(null)}
      >
        <View style={styles.modalRoot}>
          {selectedSession && (
            <StudyResultView
              session={selectedSession}
              primaryLabel="Close"
              onDone={() => setSelectedSession(null)}
              onFramesDeleted={() => void refreshLocal()}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: theme.spacing.md, // 12px gaps
  },
  bodyBold: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.body,
    color:       theme.colors.text,
    fontVariant: ["tabular-nums"],
  },
  smallText: {
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  smallBold: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  recoveryCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.graceLine,
    padding:         14,
    gap:             10,
  },
  recoveryHeader: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  recoveryTitle: {
    flex:        1,
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    theme.fontSize.body,
    color:       theme.colors.text,
    fontVariant: ["tabular-nums"],
  },
  retryCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.missedLine,
    padding:         14,
    gap:             10,
  },
  recoveryBtns: {
    flexDirection: "row",
    gap:           10,
  },
  discardBtn: {
    flex:            1,
    paddingVertical: 10,
    borderRadius:    theme.radius.md,
    borderWidth:     1,
    borderColor:     theme.colors.missedLine,
    backgroundColor: theme.colors.missedSoft,
    alignItems:      "center",
  },
  finishBtn: {
    flex:            1,
    paddingVertical: 10,
    borderRadius:    theme.radius.md,
    backgroundColor: theme.colors.grace,
    alignItems:      "center",
  },
  heroCard: {
    backgroundColor:   theme.colors.surface,
    borderRadius:      theme.radius.xl,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    paddingVertical:   28,
    paddingHorizontal: theme.spacing.lg,
    alignItems:        "center",
    gap:               6,
  },
  shareBtn: {
    position:       "absolute",
    top:            12,
    right:          12,
    width:          38,
    height:         38,
    borderRadius:   19,
    alignItems:     "center",
    justifyContent: "center",
  },
  streakRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  streakNum: {
    fontFamily:         theme.fonts.heading,
    fontSize:           theme.fontSize.hero,
    lineHeight:         theme.fontSize.hero + 4,
    color:              theme.colors.text,
    fontVariant:        ["tabular-nums"],
    includeFontPadding: false,
  },
  startCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    gap:             12,
  },
  goalTop: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
  },
  progressTrack: {
    width:           "100%",
    height:          6,
    borderRadius:    3,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  progressFill: {
    height:       "100%",
    borderRadius: 3,
  },
  weekCard: {
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         14,
  },
  utilRow: {
    flexDirection:  "row",
    justifyContent: "center",
    gap:            theme.spacing.md,
    paddingTop:     4,
  },
  utilBtn: {
    width:           44,
    height:          44,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
  modalRoot: {
    flex:            1,
    backgroundColor: theme.colors.background,
  },
  modalHeader: {
    flexDirection:     "row",
    alignItems:        "center",
    justifyContent:    "space-between",
    paddingHorizontal: theme.spacing.lg,
    paddingVertical:   14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  closeBtn: {
    width:          40,
    height:         40,
    alignItems:     "center",
    justifyContent: "center",
  },
  historyScroll: {
    padding: theme.spacing.lg,
    gap:     10,
  },
  historyRow: {
    flexDirection:     "row",
    alignItems:        "center",
    justifyContent:    "space-between",
    backgroundColor:   theme.colors.surface,
    borderRadius:      theme.radius.lg,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    paddingVertical:   14,
    paddingHorizontal: 16,
  },
  historyLeft: {
    gap: 2,
  },
  trashBtn: {
    width:           38,
    height:          38,
    borderRadius:    theme.radius.md,
    alignItems:      "center",
    justifyContent:  "center",
    backgroundColor: theme.colors.surfaceRaised,
  },
  storageText: {
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    textAlign:   "center",
    marginTop:   8,
    fontVariant: ["tabular-nums"],
  },
});
