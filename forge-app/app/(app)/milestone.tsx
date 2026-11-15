/**
 * Milestone celebration modal.
 *
 * Route: app/(app)/milestone.tsx
 * Open via: router.replace({ pathname: "/(app)/milestone", params: { n: "7" } })
 *
 * Shows a particle burst, big streak number, praise line, and a Continue button.
 * Continue navigates to /(app)/ (home).
 */
"use client";
import React, { useEffect, useRef } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  Dimensions,
  StatusBar,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  withSequence,
  Easing,
  interpolate,
  runOnJS,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, router } from "expo-router";

import { theme } from "../../src/theme";
import { AppText } from "../../src/components/AppText";

const { width: W, height: H } = Dimensions.get("window");
const NUM_PARTICLES = 24;

// ─── Particle colours ─────────────────────────────────────────────────────────

const PARTICLE_COLORS = [
  theme.colors.accent,
  "#FFB347",
  theme.colors.success,
  "#FFE066",
  "#FF7A1A",
  "#3DDC97",
];

// ─── Deterministic praise lines per milestone ─────────────────────────────────

function praiseFor(n: number): string {
  if (n >= 365) return "A whole year. Legendary.";
  if (n >= 180) return "Half a year of showing up. Unstoppable.";
  if (n >= 100) return "Triple digits. You are built different.";
  if (n >= 90)  return "90 days. A new you has arrived.";
  if (n >= 60)  return "Two months strong. The habit is yours.";
  if (n >= 30)  return "30 days. The streak is real. Keep it.";
  if (n >= 21)  return "21 days. Habit locked in.";
  if (n >= 14)  return "Two weeks solid. No looking back.";
  if (n >= 7)   return "One full week. The streak begins.";
  return "Every rep counts. Keep going.";
}

// ─── Single particle ─────────────────────────────────────────────────────────

interface ParticleProps {
  color: string;
  angle: number;   // radians
  delay: number;   // ms
  size: number;    // px
}

function Particle({ color, angle, delay, size }: ParticleProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withTiming(1, {
        duration: 900,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  const dist = 120 + Math.random() * 100;

  const style = useAnimatedStyle(() => {
    const p = progress.value;
    const x = Math.cos(angle) * dist * p;
    const y = Math.sin(angle) * dist * p;
    const opacity = interpolate(p, [0, 0.2, 0.8, 1], [0, 1, 1, 0]);
    return {
      transform: [
        { translateX: x },
        { translateY: y },
        { scale: interpolate(p, [0, 0.3, 1], [0.2, 1.2, 0.5]) },
      ],
      opacity,
    };
  });

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width:  size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function MilestoneScreen() {
  const { n } = useLocalSearchParams<{ n?: string }>();
  const milestone = parseInt(n ?? "0", 10);

  // ── Entrance animations ─────────────────────────────────────────────────────
  const glowOpacity  = useSharedValue(0);
  const numberScale  = useSharedValue(0.5);
  const numberOpacity = useSharedValue(0);
  const subtitleY    = useSharedValue(20);
  const subtitleOpacity = useSharedValue(0);
  const btnOpacity   = useSharedValue(0);
  const btnY         = useSharedValue(16);

  const hapticsTriggered = useRef(false);

  useEffect(() => {
    // Haptic
    if (!hapticsTriggered.current) {
      hapticsTriggered.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    // Glow
    glowOpacity.value = withDelay(100, withTiming(1, { duration: 600 }));

    // Big number
    numberScale.value = withDelay(
      200,
      withSpring(1, { damping: 10, stiffness: 100 }),
    );
    numberOpacity.value = withDelay(200, withTiming(1, { duration: 300 }));

    // Subtitle
    subtitleOpacity.value = withDelay(500, withTiming(1, { duration: 400 }));
    subtitleY.value = withDelay(
      500,
      withTiming(0, { duration: 400, easing: Easing.out(Easing.quad) }),
    );

    // Button
    btnOpacity.value = withDelay(800, withTiming(1, { duration: 350 }));
    btnY.value = withDelay(
      800,
      withTiming(0, { duration: 350, easing: Easing.out(Easing.quad) }),
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Button press scale ──────────────────────────────────────────────────────
  const btnScale = useSharedValue(1);
  const btnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }],
    opacity: btnOpacity.value,
    translateY: btnY.value,
  }));

  const handleContinue = () => {
    btnScale.value = withSequence(
      withTiming(0.96, { duration: 80 }),
      withTiming(1, { duration: 120 }),
    );
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // slight delay so animation finishes before navigation
    setTimeout(() => router.replace("/(app)/"), 180);
  };

  // ── Animated styles ─────────────────────────────────────────────────────────
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
  }));

  const numberStyle = useAnimatedStyle(() => ({
    transform: [{ scale: numberScale.value }],
    opacity:   numberOpacity.value,
  }));

  const subtitleStyle = useAnimatedStyle(() => ({
    opacity:   subtitleOpacity.value,
    transform: [{ translateY: subtitleY.value }],
  }));

  // ── Build particles ─────────────────────────────────────────────────────────
  const particles = Array.from({ length: NUM_PARTICLES }, (_, i) => ({
    angle: (i / NUM_PARTICLES) * Math.PI * 2,
    color: PARTICLE_COLORS[i % PARTICLE_COLORS.length] as string,
    delay: 80 + (i % 6) * 40,
    size:  6 + (i % 4) * 3,
  }));

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />

      {/* Background glow */}
      <Animated.View style={[styles.glow, glowStyle]} pointerEvents="none" />

      {/* Particle burst */}
      <View style={styles.particleContainer} pointerEvents="none">
        {particles.map((p, i) => (
          <Particle key={i} {...p} />
        ))}
      </View>

      {/* Content */}
      <View style={styles.content}>

        {/* Milestone badge */}
        <Animated.View style={[styles.badgeWrap, numberStyle]}>
          <AppText style={styles.streakNumber}>{milestone}</AppText>
          <AppText style={styles.streakLabel}>day streak</AppText>
        </Animated.View>

        {/* Praise */}
        <Animated.View style={subtitleStyle}>
          <AppText style={styles.praise}>{praiseFor(milestone)}</AppText>
        </Animated.View>

        {/* Spacer */}
        <View style={styles.spacer} />

        {/* Continue button */}
        <Animated.View style={btnAnimStyle}>
          <Pressable style={styles.btn} onPress={handleContinue}>
            <AppText style={styles.btnText}>Continue</AppText>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: theme.colors.background,
    alignItems:      "center",
    justifyContent:  "center",
  },

  glow: {
    position:     "absolute",
    width:        320,
    height:       320,
    borderRadius: 160,
    backgroundColor: theme.colors.accentGlow,
    // soft diffuse effect
    shadowColor:  theme.colors.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius:  80,
  },

  particleContainer: {
    position:       "absolute",
    width:          0,
    height:         0,
    top:            H / 2,
    left:           W / 2,
    alignItems:     "center",
    justifyContent: "center",
  },

  content: {
    flex:           1,
    alignItems:     "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingBottom:  48,
    gap:            0,
  },

  badgeWrap: {
    alignItems: "center",
    marginBottom: 20,
  },

  streakNumber: {
    fontFamily:        theme.fonts.soraExtraBold ?? theme.fonts.soraBold,
    fontSize:          96,
    lineHeight:        96,
    color:             theme.colors.accent,
    includeFontPadding: false,
    textShadowColor:   theme.colors.accentGlow,
    textShadowOffset:  { width: 0, height: 0 },
    textShadowRadius:  24,
  },

  streakLabel: {
    fontFamily: theme.fonts.soraBold,
    fontSize:   22,
    color:      theme.colors.text,
    marginTop:  4,
    letterSpacing: 1,
  },

  praise: {
    fontFamily: theme.fonts.interMedium,
    fontSize:   17,
    color:      theme.colors.textMuted,
    textAlign:  "center",
    lineHeight: 26,
    marginTop:  8,
  },

  spacer: {
    height: 60,
  },

  btn: {
    backgroundColor: theme.colors.accent,
    borderRadius:    theme.radius.lg,
    paddingVertical: 16,
    paddingHorizontal: 56,
    shadowColor:     theme.colors.accent,
    shadowOffset:    { width: 0, height: 4 },
    shadowOpacity:   0.4,
    shadowRadius:    16,
    elevation:       8,
  },

  btnText: {
    fontFamily: theme.fonts.soraBold,
    fontSize:   16,
    color:      "#fff",
    letterSpacing: 0.5,
  },
});
