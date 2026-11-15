import React, { useCallback, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  Pressable,
} from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { MapPin } from "lucide-react-native";

import { theme } from "../../src/theme";
import { useAuth } from "../../src/auth/AuthContext";
import { Screen } from "../../src/components/Screen";
import { AppText } from "../../src/components/AppText";
import { Avatar } from "../../src/components/Avatar";
import { Card } from "../../src/components/Card";
import { PrimaryButton } from "../../src/components/PrimaryButton";
import { Skeleton } from "../../src/components/Skeleton";
import { StreakRing } from "../../src/components/StreakRing";
import { WeekStrip } from "../../src/components/WeekStrip";
import { api, ApiError } from "../../src/api/client";
import { getMotivationLine } from "../../src/lib/motivation";
import { firstName, timeGreeting } from "../../src/lib/utils";
import type { GymSummary } from "../../src/types/api";

// ─── Today's date string (IST-ish, used only for stable motivation line) ──────
function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

// ─── Main screen ──────────────────────────────────────────────────────────────
export default function HomeScreen() {
  const { user } = useAuth();
  const [summary,  setSummary]  = useState<GymSummary | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.get<GymSummary>("/api/v1/habits/gym/summary");
      setSummary(data);
      // Celebrate milestone if just reached
      if (data.justReachedMilestone) {
        router.push({
          pathname: "/(app)/milestone",
          params: { n: String(data.justReachedMilestone) },
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Could not load your data.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Load on mount
  React.useEffect(() => { void loadSummary(); }, [loadSummary]);

  const handleCheckin = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/(app)/checkin");
  };

  const handleSetLocation = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/(app)/set-gym-location");
  };

  const today = todayStr();
  const motiv = summary
    ? getMotivationLine(today, {
        checkedInToday:  summary.checkedInToday,
        todayIsRestDay:  summary.todayIsRestDay,
        currentStreak:   summary.currentStreak,
        daysToMilestone: summary.nextMilestone?.daysToGo ?? null,
      })
    : null;

  // ── Determine action button state ─────────────────────────────────────────
  const actionState: "checkin" | "done" | "rest" | "no-location" | "loading" =
    loading           ? "loading"
    : !summary        ? "loading"
    : !summary.hasLocation       ? "no-location"
    : summary.todayIsRestDay     ? "rest"
    : summary.checkedInToday     ? "done"
    : "checkin";

  const ACTION_LABEL: Record<typeof actionState, string> = {
    "checkin":     "Check in at the gym",
    "done":        "Checked in today ✓",
    "rest":        "Rest day — recharge",
    "no-location": "Set your gym location",
    "loading":     "Loading…",
  };

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadSummary}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
      >
        {/* ── Header ───────────────────────────────────────────────────── */}
        <View style={styles.header}>
          <View>
            <AppText variant="captionMedium" color={theme.colors.textFaint}>
              {timeGreeting()},
            </AppText>
            <AppText variant="titleLg">{firstName(user?.name)}</AppText>
          </View>
          <Avatar uri={user?.avatarUrl} name={user?.name} size={42} />
        </View>

        {/* ── Error state ──────────────────────────────────────────────── */}
        {errorMsg && !loading && (
          <Card style={styles.errorCard}>
            <AppText variant="bodySemiBold" color={theme.colors.danger}>
              Couldn't load data
            </AppText>
            <AppText variant="body" color={theme.colors.textMuted} style={styles.errorBody}>
              {errorMsg}
            </AppText>
            <Pressable style={styles.retryBtn} onPress={() => void loadSummary()}>
              <AppText variant="bodySemiBold" color={theme.colors.accent}>Retry</AppText>
            </Pressable>
          </Card>
        )}

        {/* ── Loading skeleton ─────────────────────────────────────────── */}
        {loading && !summary && (
          <View style={styles.skeletonWrap}>
            <Skeleton width={220} height={220} borderRadius={110} style={styles.ringSkelly} />
            <Skeleton width={200} height={18} borderRadius={9}  style={{ marginTop: 24 }} />
            <Skeleton width={280} height={56} borderRadius={18} style={{ marginTop: 32 }} />
          </View>
        )}

        {/* ── Streak ring hero ─────────────────────────────────────────── */}
        {summary && (
          <>
            <View style={styles.hero}>
              <StreakRing
                streak={summary.currentStreak}
                target={summary.nextMilestone?.target ?? Math.max(summary.currentStreak + 1, 3)}
              />

              {/* Motivation line */}
              <AppText
                variant="body"
                color={theme.colors.textMuted}
                style={styles.motiv}
              >
                {motiv}
              </AppText>

              {/* Stat row */}
              <View style={styles.statRow}>
                <StatCard label="Best streak" value={String(summary.bestStreak)} />
                <StatCard label="Total check-ins" value={String(summary.totalCheckins)} />
              </View>
            </View>

            {/* ── Week strip ───────────────────────────────────────────── */}
            <View style={styles.section}>
              <AppText variant="captionMedium" color={theme.colors.textFaint} style={styles.sectionLabel}>
                THIS WEEK
              </AppText>
              <WeekStrip week={summary.week} />
            </View>

            {/* ── Streak broken notice ─────────────────────────────────── */}
            {!summary.checkedInToday && !summary.todayIsRestDay && summary.currentStreak === 0 && summary.totalCheckins > 0 && (
              <Card style={styles.brokenCard}>
                <AppText variant="bodySemiBold">Fresh start.</AppText>
                <AppText variant="body" color={theme.colors.textMuted} style={{ marginTop: 4 }}>
                  Your best was {summary.bestStreak} {summary.bestStreak === 1 ? "day" : "days"}.
                  Build a new streak starting today.
                </AppText>
              </Card>
            )}

            {/* ── Next milestone hint ──────────────────────────────────── */}
            {summary.nextMilestone && !summary.checkedInToday && !summary.todayIsRestDay && (
              <View style={styles.milestoneRow}>
                <AppText variant="caption" color={theme.colors.textFaint}>
                  {summary.nextMilestone.daysToGo} more {summary.nextMilestone.daysToGo === 1 ? "day" : "days"} to{" "}
                  <AppText variant="captionMedium" color={theme.colors.accent}>
                    {summary.nextMilestone.target}-day milestone
                  </AppText>
                </AppText>
              </View>
            )}
          </>
        )}

        {/* ── Action button ────────────────────────────────────────────── */}
        <View style={styles.actionWrap}>
          {actionState === "no-location" ? (
            <PrimaryButton onPress={handleSetLocation} icon={<MapPin size={18} color="#fff" strokeWidth={1.75} />}>
              {ACTION_LABEL["no-location"]}
            </PrimaryButton>
          ) : (
            <PrimaryButton
              onPress={actionState === "checkin" ? handleCheckin : () => {}}
              loading={actionState === "loading"}
              disabled={actionState === "done" || actionState === "rest"}
            >
              {ACTION_LABEL[actionState]}
            </PrimaryButton>
          )}
        </View>

        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statCard}>
      <AppText variant="heading" style={styles.statValue}>{value}</AppText>
      <AppText variant="caption" color={theme.colors.textFaint}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: theme.screenPadding,
    paddingTop:        16,
  },
  header: {
    flexDirection:  "row",
    justifyContent: "space-between",
    alignItems:     "center",
    marginBottom:   32,
  },
  skeletonWrap: {
    alignItems: "center",
    gap: 12,
    paddingTop: 32,
  },
  ringSkelly: {
    alignSelf: "center",
  },
  hero: {
    alignItems: "center",
    gap: 20,
    marginBottom: 32,
  },
  motiv: {
    textAlign:  "center",
    lineHeight: 22,
    maxWidth:   280,
  },
  statRow: {
    flexDirection: "row",
    gap:           12,
    width:         "100%",
  },
  statCard: {
    flex:            1,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         16,
    alignItems:      "center",
    gap:             4,
  },
  statValue: {
    fontSize: 32,
    color:    theme.colors.text,
  },
  section: {
    marginBottom: 20,
    gap: 12,
  },
  sectionLabel: {
    letterSpacing: 1,
  },
  brokenCard: {
    marginBottom: 16,
    padding: 16,
  },
  milestoneRow: {
    alignItems:   "center",
    marginBottom: 16,
  },
  actionWrap: {
    marginTop: 8,
  },
  errorCard: {
    marginBottom: 20,
    gap: 8,
  },
  errorBody: {
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 4,
  },
});
