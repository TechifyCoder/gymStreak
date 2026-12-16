/**
 * HomeBadgeRow — compact single-card badge summary shared by Gym and Study Home.
 * Tapping opens /(app)/badges?habit=<habit>.
 */
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

import { AppText } from "../components/AppText";
import { theme } from "../theme";
import { getBadgeInfo, TIER_COLORS, type BadgeHabit } from "./badgeCatalog";
import { BadgeMedal, formatBadgeDate } from "./BadgeMedal";
import { pickHomeBadge, type EarnedBadgeRef } from "./pickHomeBadge";

interface HomeBadgeRowProps {
  habit:      BadgeHabit;
  earnedList: EarnedBadgeRef[];
  streak:     number;
}

export function HomeBadgeRow({ habit, earnedList, streak }: HomeBadgeRowProps) {
  const picked = pickHomeBadge(earnedList, streak, habit);
  const info = getBadgeInfo(habit, picked.milestone);
  const tierColor = TIER_COLORS[info.tier].color;

  const handlePress = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: "/(app)/badges", params: { habit } });
  };

  if (picked.kind === "earned") {
    const dateLabel = formatBadgeDate(picked.earnedDate);
    const subParts: string[] = [];
    if (dateLabel) subParts.push(`earned ${dateLabel}`);
    else subParts.push("earned");
    if (picked.daysToNext !== null && picked.daysToNext <= 10) {
      subParts.push(
        `${picked.daysToNext} ${picked.daysToNext === 1 ? "day" : "days"} to go`,
      );
    }

    return (
      <Pressable
        style={styles.card}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`${picked.name} badge. Open all ${habit} badges.`}
      >
        <BadgeMedal
          habit={habit}
          milestone={picked.milestone}
          state="earned"
          size="sm"
          earnedAt={picked.earnedDate}
          showLabel={false}
        />
        <View style={styles.textCol}>
          <AppText style={styles.title} numberOfLines={1}>
            {picked.name}
          </AppText>
          <AppText style={styles.sub} color={theme.colors.textMuted} numberOfLines={1}>
            {subParts.join(" · ")}
          </AppText>
        </View>
        <Ionicons name="chevron-forward-outline" size={20} color={theme.colors.textMuted} />
      </Pressable>
    );
  }

  return (
    <Pressable
      style={styles.card}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`First badge: ${picked.name} at ${picked.milestone} days. Open all ${habit} badges.`}
    >
      <BadgeMedal
        habit={habit}
        milestone={picked.milestone}
        state="next"
        size="sm"
        currentStreak={streak}
        showLabel={false}
      />
      <View style={styles.textCol}>
        <AppText style={styles.title} numberOfLines={1}>
          First badge: {picked.name} at {picked.milestone} days
        </AppText>
        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width:           `${Math.round(picked.progress * 100)}%`,
                backgroundColor: tierColor,
              },
            ]}
          />
        </View>
        {picked.daysToNext <= 10 && (
          <AppText style={styles.sub} color={theme.colors.textMuted}>
            {picked.daysToNext} {picked.daysToNext === 1 ? "day" : "days"} to go
          </AppText>
        )}
      </View>
      <Ionicons name="chevron-forward-outline" size={20} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection:   "row",
    alignItems:      "center",
    gap:             theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius:    theme.radius.xl,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    padding:         theme.spacing.lg,
    minHeight:       44,
  },
  textCol: {
    flex: 1,
    gap:  4,
  },
  title: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.body,
    color:      theme.colors.text,
  },
  sub: {
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  progressTrack: {
    width:           "100%",
    height:          4,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  progressFill: {
    height:       "100%",
    borderRadius: theme.radius.full,
  },
});
