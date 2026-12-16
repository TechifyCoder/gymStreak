/**
 * BadgeMedal — circular medal using @expo/vector-icons (MaterialCommunityIcons)
 * and exact tier colors/tints from badgeCatalog.ts + theme tokens.
 */
import React from "react";
import { StyleSheet, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Lock } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { theme } from "../theme";
import { getBadgeInfo, TIER_COLORS, type BadgeHabit } from "./badgeCatalog";

export type BadgeMedalState = "earned" | "next" | "locked";
export type BadgeMedalSize = "sm" | "md" | "lg";

export interface BadgeMedalProps {
  habit:         BadgeHabit;
  milestone:     number;
  state:         BadgeMedalState;
  size?:         BadgeMedalSize;
  earnedAt?:     string | null;
  currentStreak?: number;
  showLabel?:    boolean;
}

const SIZE_MAP: Record<
  BadgeMedalSize,
  { circle: number; icon: number; ring: number; lock: number; lockBadge: number }
> = {
  sm: { circle: 44, icon: 21, ring: 2.5, lock: 10, lockBadge: 16 },
  md: { circle: 72, icon: 32, ring: 3,   lock: 12, lockBadge: 22 },
  lg: { circle: 132, icon: 58, ring: 4,  lock: 18, lockBadge: 30 },
};

const IST_TIMEZONE = "Asia/Kolkata";

export function formatBadgeDate(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3) return dateStr;
  const dt = new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!, 6, 30, 0));
  if (!Number.isFinite(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIMEZONE,
    day:      "numeric",
    month:    "short",
  }).format(dt);
}

export function BadgeMedal({
  habit,
  milestone,
  state,
  size = "md",
  earnedAt = null,
  currentStreak = 0,
  showLabel = true,
}: BadgeMedalProps) {
  const info = getBadgeInfo(habit, milestone);
  const tierSpec = TIER_COLORS[info.tier];
  const dims = SIZE_MAP[size];
  const formattedDate = formatBadgeDate(earnedAt);

  const isEarned = state === "earned";
  const isNext = state === "next";
  const isLocked = state === "locked";

  const ringColor = isLocked ? theme.colors.textFaint : tierSpec.color;
  const bgColor = isLocked ? theme.colors.surfaceRaised : tierSpec.tint;
  const iconColor = isLocked ? theme.colors.textFaint : tierSpec.color;
  const progress = Math.max(0, Math.min(currentStreak / Math.max(1, milestone), 1));

  const a11yLabel = isEarned && formattedDate
    ? `${info.name} badge, ${milestone} days, earned on ${formattedDate}`
    : isEarned
      ? `${info.name} badge, ${milestone} days, earned`
      : isNext
        ? `${info.name} badge, ${milestone} days, next milestone`
        : `${info.name} badge, ${milestone} days, locked`;

  return (
    <View style={styles.wrap} accessible accessibilityLabel={a11yLabel}>
      <View
        style={[
          styles.circle,
          {
            width:           dims.circle,
            height:          dims.circle,
            borderRadius:    dims.circle / 2,
            borderWidth:     dims.ring,
            borderColor:     ringColor,
            borderStyle:     isNext ? "dashed" : "solid",
            backgroundColor: bgColor,
            opacity:         isNext ? 0.68 : isLocked ? 0.72 : 1,
          },
          isEarned && {
            shadowColor:   tierSpec.color,
            shadowOffset:  { width: 0, height: 0 },
            shadowOpacity: size === "lg" ? 0.75 : 0.45,
            shadowRadius:  size === "lg" ? 24 : 10,
            elevation:     size === "lg" ? 14 : 6,
          },
        ]}
      >
        <MaterialCommunityIcons
          name={info.icon as keyof typeof MaterialCommunityIcons.glyphMap}
          size={dims.icon}
          color={iconColor}
        />

        {isLocked && (
          <View
            style={[
              styles.lockOverlay,
              {
                width:        dims.lockBadge,
                height:       dims.lockBadge,
                borderRadius: dims.lockBadge / 2,
              },
            ]}
          >
            <Lock size={dims.lock} color={theme.colors.textMuted} strokeWidth={2} />
          </View>
        )}
      </View>

      {isNext && size !== "sm" && (
        <View style={[styles.progressTrack, { width: dims.circle }]}>
          <View
            style={[
              styles.progressFill,
              {
                width:           `${Math.round(progress * 100)}%`,
                backgroundColor: tierSpec.color,
              },
            ]}
          />
        </View>
      )}

      {showLabel && size !== "lg" && (
        <View style={styles.labelWrap}>
          <AppText
            variant="captionMedium"
            color={isEarned ? theme.colors.text : theme.colors.textMuted}
            numberOfLines={2}
            style={[styles.name, (isNext || isLocked) && styles.dimText]}
          >
            {info.name}
          </AppText>
          <AppText
            variant="caption"
            color={theme.colors.textFaint}
            style={styles.days}
          >
            {milestone} days
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
  },
  circle: {
    alignItems:     "center",
    justifyContent: "center",
  },
  lockOverlay: {
    position:        "absolute",
    bottom:          -2,
    right:           -2,
    backgroundColor: theme.colors.surface,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
  progressTrack: {
    height:          4,
    borderRadius:    2,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
    marginTop:       8,
  },
  progressFill: {
    height:       "100%",
    borderRadius: 2,
  },
  labelWrap: {
    alignItems: "center",
    marginTop:  6,
    gap:        1,
    maxWidth:   104,
  },
  name: {
    textAlign:  "center",
    lineHeight: 15,
  },
  dimText: {
    opacity: 0.65,
  },
  days: {
    fontVariant: ["tabular-nums"],
  },
});
