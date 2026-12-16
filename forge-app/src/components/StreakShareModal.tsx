/**
 * StreakShareModal — offline 1080×1350 streak card preview + PNG share.
 *
 * Privacy guarantee: NO photo, NO location, NO user name, and NO email on the card.
 */
import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import { Flame } from "lucide-react-native";

import { getBadgeInfo, type BadgeHabit } from "../badges/badgeCatalog";
import { BadgeMedal } from "../badges/BadgeMedal";
import { studiedTodayShareLine } from "../copy/insights";
import { theme } from "../theme";
import { AppText } from "./AppText";

const CARD_W = 1080;
const CARD_H = 1350;

export interface ShareCardLatestBadge {
  milestone: number;
  name:      string;
}

interface StreakShareModalProps {
  visible:              boolean;
  habit:                BadgeHabit;
  streak:               number;
  bestStreak:           number;
  latestBadge:          ShareCardLatestBadge | null;
  studiedTodaySeconds?: number;
  onClose:              () => void;
}

function ShareCardCanvas({
  habit,
  streak,
  bestStreak,
  latestBadge,
  studiedTodaySeconds,
}: {
  habit:                BadgeHabit;
  streak:               number;
  bestStreak:           number;
  latestBadge:          ShareCardLatestBadge | null;
  studiedTodaySeconds?: number;
}) {
  const habitLabel = habit === "gym" ? "Gym streak" : "Study streak";
  const badgeInfo = latestBadge ? getBadgeInfo(habit, latestBadge.milestone) : null;

  return (
    <View style={styles.canvas} collapsable={false}>
      {/* Top: Forge flame logo + habit title */}
      <View style={styles.topGroup}>
        <View style={styles.flameCircle}>
          <Flame size={92} color={theme.colors.accent} strokeWidth={1.75} />
        </View>
        <AppText style={styles.habitTitle}>{habitLabel}</AppText>
      </View>

      {/* Center: massive streak number */}
      <View style={styles.centerGroup}>
        <AppText style={styles.bigStreak}>{String(streak)}</AppText>
        <AppText style={styles.daysWord}>{streak === 1 ? "day" : "days"}</AppText>
        {habit === "study" && studiedTodaySeconds !== undefined && (
          <AppText style={styles.studiedToday}>
            {studiedTodayShareLine(studiedTodaySeconds)}
          </AppText>
        )}
      </View>

      {/* Optional latest badge */}
      {latestBadge && badgeInfo && (
        <View style={styles.badgeGroup}>
          <BadgeMedal
            habit={habit}
            milestone={latestBadge.milestone}
            state="earned"
            size="lg"
            showLabel={false}
          />
          <AppText style={styles.badgeName}>{badgeInfo.name}</AppText>
        </View>
      )}

      {/* Best streak in green */}
      <AppText style={styles.bestText}>
        Best: {bestStreak} {bestStreak === 1 ? "day" : "days"}
      </AppText>

      {/* Footer */}
      <AppText style={styles.footerText}>Forge</AppText>
    </View>
  );
}

export function StreakShareModal({
  visible,
  habit,
  streak,
  bestStreak,
  latestBadge,
  studiedTodaySeconds,
  onClose,
}: StreakShareModalProps) {
  const captureViewRef = useRef<View>(null);
  const [sharing, setSharing] = useState(false);

  const screenW = Dimensions.get("window").width;
  const maxPreviewW = Math.min(screenW - 48, 340);
  const scale = maxPreviewW / CARD_W;
  const previewH = Math.round(CARD_H * scale);

  const handleShare = async () => {
    if (!captureViewRef.current || sharing) return;
    setSharing(true);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Alert.alert("Sharing unavailable", "Sharing is not available on this device.");
        return;
      }

      const uri = await captureRef(captureViewRef.current, {
        format:  "png",
        quality: 1,
        width:   CARD_W,
        height:  CARD_H,
        result:  "tmpfile",
      });

      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
      });
    } catch (err) {
      console.warn("[share] failed:", String(err));
      Alert.alert("Couldn't share", "Could not create the share image. Please try again.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        {/* Off-screen unscaled 1080×1350 node for sharp PNG capture */}
        <View style={styles.offscreen} pointerEvents="none" collapsable={false}>
          <View ref={captureViewRef} collapsable={false}>
            <ShareCardCanvas
              habit={habit}
              streak={streak}
              bestStreak={bestStreak}
              latestBadge={latestBadge}
              studiedTodaySeconds={studiedTodaySeconds}
            />
          </View>
        </View>

        <View style={styles.sheet}>
          {/* Scaled visual preview */}
          <View style={[styles.previewBox, { width: maxPreviewW, height: previewH }]}>
            <View
              style={{
                width:     CARD_W,
                height:    CARD_H,
                transform: [{ scale }],
              }}
            >
              <ShareCardCanvas
                habit={habit}
                streak={streak}
                bestStreak={bestStreak}
                latestBadge={latestBadge}
                studiedTodaySeconds={studiedTodaySeconds}
              />
            </View>
          </View>

          <View style={styles.btnRow}>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <AppText variant="bodySemiBold" color={theme.colors.textMuted}>
                Close
              </AppText>
            </Pressable>
            <Pressable
              style={styles.shareBtn}
              onPress={() => void handleShare()}
              disabled={sharing}
            >
              {sharing ? (
                <ActivityIndicator size="small" color={theme.colors.background} />
              ) : (
                <AppText variant="bodySemiBold" color={theme.colors.background}>
                  Share
                </AppText>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex:            1,
    justifyContent:  "center",
    alignItems:      "center",
    backgroundColor: "rgba(0, 0, 0, 0.85)",
    padding:         20,
  },
  offscreen: {
    position: "absolute",
    left:     -5000,
    top:      0,
    width:    CARD_W,
    height:   CARD_H,
  },
  sheet: {
    alignItems: "center",
    gap:        20,
  },
  previewBox: {
    alignItems:     "center",
    justifyContent: "center",
    borderRadius:   theme.radius.lg,
    overflow:       "hidden",
    borderWidth:    1,
    borderColor:    theme.colors.border,
  },
  btnRow: {
    flexDirection: "row",
    gap:           12,
    width:         320,
    maxWidth:      "100%",
  },
  closeBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems:      "center",
  },
  shareBtn: {
    flex:            1,
    paddingVertical: 14,
    borderRadius:    theme.radius.lg,
    backgroundColor: theme.colors.accent,
    alignItems:      "center",
    justifyContent:  "center",
  },
  // ── 1080 × 1350 card layout ────────────────────────────────────────────────
  canvas: {
    width:             CARD_W,
    height:            CARD_H,
    backgroundColor:   theme.colors.background,
    alignItems:        "center",
    justifyContent:    "space-between",
    paddingVertical:   96,
    paddingHorizontal: 72,
  },
  topGroup: {
    alignItems: "center",
    gap:        24,
  },
  flameCircle: {
    width:           168,
    height:          168,
    borderRadius:    84,
    backgroundColor: theme.colors.accentSoft,
    alignItems:      "center",
    justifyContent:  "center",
  },
  habitTitle: {
    fontFamily:    theme.fonts.headingSemi,
    fontSize:      48,
    color:         theme.colors.textMuted,
    letterSpacing: 1,
  },
  centerGroup: {
    alignItems: "center",
  },
  bigStreak: {
    fontFamily:         theme.fonts.heading,
    fontSize:           280,
    lineHeight:         296,
    color:              theme.colors.text,
    fontVariant:        ["tabular-nums"],
    includeFontPadding: false,
  },
  daysWord: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   52,
    color:      theme.colors.textMuted,
    marginTop:  -8,
  },
  studiedToday: {
    fontFamily:  theme.fonts.bodySemiBold,
    fontSize:    38,
    color:       theme.colors.accent,
    marginTop:   20,
    fontVariant: ["tabular-nums"],
  },
  badgeGroup: {
    alignItems: "center",
    gap:        16,
  },
  badgeName: {
    fontFamily: theme.fonts.headingSemi,
    fontSize:   40,
    color:      theme.colors.text,
  },
  bestText: {
    fontFamily:  theme.fonts.headingSemi,
    fontSize:    44,
    color:       theme.colors.success,
    fontVariant: ["tabular-nums"],
  },
  footerText: {
    fontFamily:    theme.fonts.heading,
    fontSize:      36,
    color:         theme.colors.textFaint,
    letterSpacing: 4,
  },
});
