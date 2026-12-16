/**
 * Badge milestone celebration modal.
 *
 * Route: app/(app)/milestone.tsx
 * Params:
 *   - n:       milestone number (e.g. "30")
 *   - tier:    optional badge tier ("bronze" | "silver" | "sapphire" | "violet" | "legend")
 *   - unseen:  optional comma-separated list of newly earned milestones to mark seen on dismiss
 *   - preview: optional "1" for dev-only preview (does not write seenBadges)
 */
"use client";
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  BackHandler,
  Dimensions,
  Pressable,
  StatusBar,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";

import { theme } from "../../src/theme";
import { useAuth } from "../../src/auth/AuthContext";
import { getBadgeInfo, TIER_COLORS, type BadgeHabit } from "../../src/badges/badgeCatalog";
import { BadgeMedal } from "../../src/badges/BadgeMedal";
import { AppText } from "../../src/components/AppText";
import { markBadgesSeen } from "../../src/lib/badgeStorage";
import { queryKeys } from "../../src/lib/queryClient";
import type { BadgesResponse, BadgeTier } from "../../src/types/api";

const { width: W, height: H } = Dimensions.get("window");
const NUM_PARTICLES = 28;
const VALID_TIERS = new Set<BadgeTier>(["bronze", "silver", "sapphire", "violet", "legend"]);

// ─── Single confetti / spark particle ─────────────────────────────────────────

interface ParticleProps {
  color: string;
  angle: number;
  delay: number;
  size:  number;
  dist:  number;
}

function Particle({ color, angle, delay, size, dist }: ParticleProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withTiming(1, {
        duration: 1_050,
        easing:   Easing.out(Easing.cubic),
      }),
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const style = useAnimatedStyle(() => {
    const p = progress.value;
    const x = Math.cos(angle) * dist * p;
    const y = Math.sin(angle) * dist * p;
    return {
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${p * 180}deg` },
        { scale: interpolate(p, [0, 0.25, 1], [0.2, 1.15, 0.45]) },
      ],
      opacity: interpolate(p, [0, 0.15, 0.78, 1], [0, 1, 1, 0]),
    };
  });

  return (
    <Animated.View
      style={[
        {
          position:        "absolute",
          width:           size,
          height:          size * (size % 2 === 0 ? 1 : 0.55),
          borderRadius:    size % 2 === 0 ? size / 2 : 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function MilestoneScreen() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { n, tier: tierParam, unseen: unseenParam, preview, habit } = useLocalSearchParams<{
    n?:       string;
    tier?:    string;
    unseen?:  string;
    preview?: string;
    habit?:   string;
  }>();

  const milestone = parseInt(n ?? "0", 10);
  const isPreview = preview === "1";
  const isStudyHabit = habit === "Study";
  const badgeHabit: BadgeHabit = isStudyHabit ? "study" : "gym";
  const badgeInfo = getBadgeInfo(badgeHabit, milestone);

  // Resolve tier from catalog/param (single source of truth)
  const cachedBadges = queryClient.getQueryData<BadgesResponse>(queryKeys.badges);
  const tier: BadgeTier = useMemo(() => {
    if (tierParam && VALID_TIERS.has(tierParam as BadgeTier)) {
      return tierParam as BadgeTier;
    }
    const found = !isStudyHabit
      ? cachedBadges?.badges.find((b) => b.milestone === milestone)
      : undefined;
    if (found) return found.tier;
    return badgeInfo.tier;
  }, [tierParam, isStudyHabit, cachedBadges, milestone, badgeInfo.tier]);

  const tierPalette = theme.badgeTiers[tier];
  const tierColors = TIER_COLORS[tier];

  // Milestones to mark seen when this modal is dismissed
  const toMarkSeen = useMemo(() => {
    const parsed = (unseenParam ?? "")
      .split(",")
      .map((s) => parseInt(s, 10))
      .filter((v) => Number.isFinite(v) && v > 0);
    if (milestone > 0 && !parsed.includes(milestone)) parsed.push(milestone);
    return parsed;
  }, [unseenParam, milestone]);

  const markedRef = useRef(false);
  const persistSeen = useCallback(async () => {
    // Keep Study celebrations separate from Gym's seenBadges:<userId> list
    if (isPreview || isStudyHabit || !user?.id || markedRef.current) return;
    markedRef.current = true;
    await markBadgesSeen(user.id, toMarkSeen);
  }, [isPreview, isStudyHabit, user?.id, toMarkSeen]);

  // Entrance animations
  const glowOpacity = useSharedValue(0);
  const badgeScale = useSharedValue(0.45);
  const badgeOpacity = useSharedValue(0);
  const textY = useSharedValue(22);
  const textOpacity = useSharedValue(0);
  const btnOpacity = useSharedValue(0);
  const btnY = useSharedValue(16);
  const hapticsTriggered = useRef(false);

  useEffect(() => {
    if (!hapticsTriggered.current) {
      hapticsTriggered.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    glowOpacity.value = withDelay(80, withTiming(1, { duration: 600 }));
    badgeScale.value = withDelay(180, withSpring(1, { damping: 10, stiffness: 105 }));
    badgeOpacity.value = withDelay(180, withTiming(1, { duration: 280 }));
    textOpacity.value = withDelay(480, withTiming(1, { duration: 380 }));
    textY.value = withDelay(480, withTiming(0, { duration: 380, easing: Easing.out(Easing.quad) }));
    btnOpacity.value = withDelay(780, withTiming(1, { duration: 320 }));
    btnY.value = withDelay(780, withTiming(0, { duration: 320, easing: Easing.out(Easing.quad) }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle Android hardware back button so dismissed badges are marked seen
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      void persistSeen();
      if (isPreview) router.back();
      else router.replace("/(app)/");
      return true;
    });
    return () => sub.remove();
  }, [persistSeen, isPreview]);

  const btnScale = useSharedValue(1);
  const btnAnimStyle = useAnimatedStyle(() => ({
    opacity:   btnOpacity.value,
    transform: [{ translateY: btnY.value }, { scale: btnScale.value }],
  }));

  const handleContinue = () => {
    btnScale.value = withSequence(
      withTiming(0.96, { duration: 80 }),
      withTiming(1, { duration: 120 }),
    );
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void persistSeen();
    setTimeout(() => {
      if (isPreview) router.back();
      else router.replace("/(app)/");
    }, 160);
  };

  const glowStyle = useAnimatedStyle(() => ({ opacity: glowOpacity.value }));
  const badgeAnimStyle = useAnimatedStyle(() => ({
    opacity:   badgeOpacity.value,
    transform: [{ scale: badgeScale.value }],
  }));
  const textStyle = useAnimatedStyle(() => ({
    opacity:   textOpacity.value,
    transform: [{ translateY: textY.value }],
  }));

  const particles = useMemo(() => {
    const palette = [tierPalette.from, tierPalette.color, "#FFFFFF", tierPalette.to];
    return Array.from({ length: NUM_PARTICLES }, (_, i) => ({
      angle: (i / NUM_PARTICLES) * Math.PI * 2,
      color: palette[i % palette.length] as string,
      delay: 80 + (i % 7) * 38,
      size:  6 + (i % 5) * 2,
      dist:  125 + (i % 4) * 32,
    }));
  }, [tierPalette]);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />

      {/* Tier-colored background glow */}
      <Animated.View
        style={[
          styles.glow,
          { backgroundColor: tierPalette.glow, shadowColor: tierPalette.color },
          glowStyle,
        ]}
        pointerEvents="none"
      />

      {/* Particle / confetti burst */}
      <View style={styles.particleContainer} pointerEvents="none">
        {particles.map((p, i) => (
          <Particle key={i} {...p} />
        ))}
      </View>

      <View style={styles.content}>
        <Animated.View style={[styles.badgeWrap, badgeAnimStyle]}>
          <BadgeMedal
            habit={badgeHabit}
            milestone={milestone}
            state="earned"
            size="lg"
            showLabel={false}
          />
        </Animated.View>

        <Animated.View style={[styles.textWrap, textStyle]}>
          <AppText variant="heading" style={styles.title}>
            {badgeInfo.name}
          </AppText>
          <AppText variant="bodyMedium" color={tierColors.color} style={styles.subtitle}>
            {milestone}-day streak
          </AppText>
        </Animated.View>

        <View style={styles.spacer} />

        <Animated.View style={btnAnimStyle}>
          <Pressable
            style={[
              styles.btn,
              {
                backgroundColor: tierPalette.color,
                shadowColor:     tierPalette.color,
              },
            ]}
            onPress={handleContinue}
          >
            <AppText variant="bodySemiBold" style={styles.btnText}>Continue</AppText>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: theme.colors.background,
    alignItems:      "center",
    justifyContent:  "center",
  },
  glow: {
    position:      "absolute",
    width:         320,
    height:        320,
    borderRadius:  160,
    opacity:       0.45,
    shadowOffset:  { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius:  80,
  },
  particleContainer: {
    position:       "absolute",
    width:          0,
    height:         0,
    top:            H / 2 - 40,
    left:           W / 2,
    alignItems:     "center",
    justifyContent: "center",
  },
  content: {
    flex:              1,
    alignItems:        "center",
    justifyContent:    "center",
    paddingHorizontal: 32,
    paddingBottom:     48,
  },
  badgeWrap: {
    alignItems:   "center",
    marginBottom: 28,
  },
  textWrap: {
    alignItems: "center",
    gap:        8,
  },
  title: {
    fontFamily: theme.fonts.heading,
    fontSize:   34,
    lineHeight: 40,
    color:      theme.colors.text,
    textAlign:  "center",
  },
  subtitle: {
    fontFamily:    theme.fonts.bodySemiBold,
    fontSize:      17,
    letterSpacing: 0.3,
    textAlign:     "center",
  },
  spacer: {
    height: 56,
  },
  btn: {
    borderRadius:      theme.radius.lg,
    paddingVertical:   16,
    paddingHorizontal: 56,
    shadowOffset:      { width: 0, height: 4 },
    shadowOpacity:     0.4,
    shadowRadius:      16,
    elevation:         8,
  },
  btnText: {
    fontFamily:    theme.fonts.heading,
    fontSize:      16,
    color:         "#0A0A0B",
    letterSpacing: 0.4,
  },
});
