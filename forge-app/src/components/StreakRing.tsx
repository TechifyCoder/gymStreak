"use client";
/**
 * StreakRing — circular SVG progress ring with animated streak number.
 * Uses react-native-svg + react-native-reanimated.
 */
import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { Flame } from "lucide-react-native";
import { theme } from "../theme";
import { AppText } from "./AppText";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface StreakRingProps {
  streak:       number;   // current streak count
  target:       number;   // next milestone (for ring progress)
  size?:        number;   // outer diameter (default 220)
  strokeWidth?: number;
}

const DEFAULT_SIZE   = 220;
const DEFAULT_STROKE = 5;

export function StreakRing({
  streak,
  target,
  size        = DEFAULT_SIZE,
  strokeWidth = DEFAULT_STROKE,
}: StreakRingProps) {
  const radius      = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;

  // Progress 0–1
  const progress = target > 0 ? Math.min(streak / target, 1) : 0;
  const progressAnim = useSharedValue(0);
  const streakAnim   = useSharedValue(0);

  useEffect(() => {
    progressAnim.value = withTiming(progress, {
      duration: 900,
      easing:   Easing.out(Easing.cubic),
    });
    streakAnim.value = withTiming(streak, {
      duration: 700,
      easing:   Easing.out(Easing.cubic),
    });
  }, [streak, progress]); // eslint-disable-line react-hooks/exhaustive-deps

  const animatedCircleProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progressAnim.value),
  }));

  // Animated number display
  const displayStyle = useAnimatedStyle(() => ({}));
  // We display streak directly — Reanimated can't animate text value easily
  // so we use a simple count-up with a JS-side interpolation trick
  const displayStreak = streak;

  const center = size / 2;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {/* Glow behind ring */}
      <View
        style={[
          styles.glow,
          {
            width:        size * 0.72,
            height:       size * 0.72,
            borderRadius: size * 0.36,
            top:          size * 0.14,
            left:         size * 0.14,
          },
        ]}
      />

      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        {/* Track */}
        <Circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="rgba(255,122,26,0.1)"
          strokeWidth={strokeWidth}
        />
        {/* Progress arc */}
        <AnimatedCircle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={theme.colors.accent}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          animatedProps={animatedCircleProps}
          rotation="-90"
          origin={`${center},${center}`}
        />
      </Svg>

      {/* Center content */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, displayStyle]}>
        <Flame size={22} color={theme.colors.accent} strokeWidth={1.5} style={styles.flame} />
        <AppText
          variant="heading"
          style={[
            styles.number,
            { fontSize: displayStreak >= 100 ? 68 : displayStreak >= 10 ? 80 : 88 },
          ]}
        >
          {displayStreak}
        </AppText>
        <AppText variant="captionMedium" color={theme.colors.textMuted} style={styles.label}>
          day streak
        </AppText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems:     "center",
    justifyContent: "center",
  },
  glow: {
    position:        "absolute",
    backgroundColor: "rgba(255,122,26,0.06)",
  },
  center: {
    alignItems:     "center",
    justifyContent: "center",
    gap:            4,
  },
  flame: {
    marginBottom: 2,
  },
  number: {
    fontSize:        88,
    color:           theme.colors.text,
    letterSpacing:   -2,
    includeFontPadding: false,
    lineHeight:      96,
  },
  label: {
    letterSpacing: 1,
    marginTop:     2,
  },
});
