/**
 * StudyResultView — shared detail view used after ending a session AND from History.
 * Shows verified minutes, frame count, IST start/end times, time-lapse player,
 * server-only warning chips, and Delete frames action.
 */
import React, { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AlertTriangle, Trash2 } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { PrimaryButton } from "../components/PrimaryButton";
import { theme } from "../theme";
import { deleteSessionFrames } from "./recorder";
import { computeExtraSeconds } from "./studyGoalUtils";
import { StudyTimelapsePlayer } from "./StudyTimelapsePlayer";

export interface StudyResultItem {
  id:              string;
  startedAt:       string;
  endedAt:         string;
  verifiedSeconds: number;
  frameCount:      number;
  plannedSeconds?: number | null;
  /** Server-reported flags only. Undefined for local-only unsynced sessions. */
  serverFlags?:    { lowFrames?: boolean; clockDrift?: boolean };
  statusLabel?:    "Synced" | "Waiting to sync" | "Not counted";
}

interface StudyResultViewProps {
  session:         StudyResultItem;
  note?:           string;
  primaryLabel?:   string;
  onDone:          () => void;
  onFramesDeleted?: () => void;
}

const IST_TIMEZONE = "Asia/Kolkata";

function formatTimeIST(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TIMEZONE,
    hour:     "numeric",
    minute:   "2-digit",
    hour12:   true,
  }).format(dt);
}

function formatDateIST(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    weekday:  "short",
    day:      "numeric",
    month:    "short",
  }).format(dt);
}

export function StudyResultView({
  session,
  note,
  primaryLabel = "Done",
  onDone,
  onFramesDeleted,
}: StudyResultViewProps) {
  const [hasFrames, setHasFrames] = useState(true);
  const [playerRefresh, setPlayerRefresh] = useState(0);

  const verifiedMinutes = Math.floor(session.verifiedSeconds / 60);
  const extraMinutes = Math.floor(computeExtraSeconds(session.verifiedSeconds, session.plannedSeconds) / 60);
  const showLowFrames = Boolean(session.serverFlags?.lowFrames);
  const showClockDrift = Boolean(session.serverFlags?.clockDrift);

  const handleDeleteFrames = () => {
    Alert.alert(
      "Delete saved frames?",
      "This frees storage space on your phone. Your verified minutes and streak stay safe.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              await deleteSessionFrames(session.id);
              setHasFrames(false);
              setPlayerRefresh((k) => k + 1);
              onFramesDeleted?.();
            })();
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <AppText variant="captionMedium" color={theme.colors.textMuted}>
          {formatDateIST(session.startedAt)}
        </AppText>
        <AppText variant="heading" style={styles.minutes}>
          {verifiedMinutes} {verifiedMinutes === 1 ? "minute" : "minutes"}
        </AppText>
        {extraMinutes > 0 && (
          <AppText variant="captionMedium" color={theme.colors.success}>
            extra +{extraMinutes} min
          </AppText>
        )}
        {note ? (
          <AppText variant="caption" color={theme.colors.grace} style={styles.note}>
            {note}
          </AppText>
        ) : null}
      </View>

      {/* Server-only warning chips (local-only sessions show none) */}
      {(showLowFrames || showClockDrift) && (
        <View style={styles.flagsRow}>
          {showLowFrames && (
            <View style={styles.flagChip}>
              <AlertTriangle size={13} color={theme.colors.grace} strokeWidth={1.75} />
              <AppText variant="captionMedium" color={theme.colors.grace}>
                Low frame count
              </AppText>
            </View>
          )}
          {showClockDrift && (
            <View style={styles.flagChip}>
              <AlertTriangle size={13} color={theme.colors.grace} strokeWidth={1.75} />
              <AppText variant="captionMedium" color={theme.colors.grace}>
                Clock changed
              </AppText>
            </View>
          )}
        </View>
      )}

      {/* Stats summary */}
      <View style={styles.metaCard}>
        <MetaCol label="Frames" value={String(session.frameCount)} />
        <View style={styles.vDivider} />
        <MetaCol label="Started (IST)" value={formatTimeIST(session.startedAt)} />
        <View style={styles.vDivider} />
        <MetaCol label="Ended (IST)" value={formatTimeIST(session.endedAt)} />
      </View>

      {/* Image-based time-lapse player */}
      <StudyTimelapsePlayer
        sessionId={session.id}
        refreshKey={playerRefresh}
        onLoaded={(count) => setHasFrames(count > 0)}
      />

      {hasFrames && (
        <Pressable style={styles.deleteBtn} onPress={handleDeleteFrames}>
          <Trash2 size={15} color={theme.colors.danger} strokeWidth={1.75} />
          <AppText variant="captionMedium" color={theme.colors.danger}>
            Delete frames
          </AppText>
        </Pressable>
      )}

      <PrimaryButton onPress={onDone}>{primaryLabel}</PrimaryButton>
    </ScrollView>
  );
}

function MetaCol({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metaCol}>
      <AppText variant="bodySemiBold" style={styles.metaValue}>
        {value}
      </AppText>
      <AppText variant="caption" color={theme.colors.textFaint}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow:          1,
    paddingHorizontal: theme.screenPadding,
    paddingTop:        24,
    paddingBottom:     36,
    gap:               16,
  },
  header: {
    alignItems: "center",
    gap:        4,
  },
  minutes: {
    fontSize:    34,
    fontVariant: ["tabular-nums"],
  },
  note: {
    textAlign: "center",
    marginTop: 4,
  },
  flagsRow: {
    flexDirection:  "row",
    flexWrap:       "wrap",
    justifyContent: "center",
    gap:            8,
  },
  flagChip: {
    flexDirection:     "row",
    alignItems:        "center",
    gap:               6,
    paddingHorizontal: 12,
    paddingVertical:   6,
    borderRadius:      theme.radius.full,
    backgroundColor:   theme.colors.graceSoft,
    borderWidth:       1,
    borderColor:       theme.colors.graceLine,
  },
  metaCard: {
    flexDirection:   "row",
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    paddingVertical: 14,
  },
  metaCol: {
    flex:       1,
    alignItems: "center",
    gap:        2,
  },
  metaValue: {
    fontVariant: ["tabular-nums"],
  },
  vDivider: {
    width:           1,
    backgroundColor: theme.colors.border,
  },
  deleteBtn: {
    flexDirection:     "row",
    alignItems:        "center",
    justifyContent:    "center",
    gap:               8,
    paddingVertical:   12,
    borderRadius:      theme.radius.lg,
    borderWidth:       1,
    borderColor:       theme.colors.missedLine,
    backgroundColor:   theme.colors.missedSoft,
  },
});
