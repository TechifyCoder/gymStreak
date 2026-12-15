/**
 * Badge — pure react-native-svg shield medal for gym streak milestones.
 *
 * Earned: full tier gradient with a soft tier-colored glow.
 * Locked: faint outline in textFaint, small Lock icon, and "N days to go".
 * No images used. No green, ember, or amber colors used.
 */
import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { Lock } from "lucide-react-native";

import { theme } from "../theme";
import { AppText } from "./AppText";
import type { BadgeTier } from "../types/api";

interface BadgeProps {
  milestone:       number;
  tier:            BadgeTier;
  earned:          boolean;
  currentStreak?:  number;
  size?:           number;
  /** Show "N days to go" (or earned date when passed) underneath. */
  showCaption?:    boolean;
  earnedDate?:     string | null;
}

// Sculpted shield silhouette (viewBox 0 0 100 112)
const OUTER_SHIELD =
  "M50 4 L90 18 C92 18.7 93 20.6 93 22.8 V53 C93 78.5 74.2 97.6 51.8 107.2 C50.6 107.7 49.4 107.7 48.2 107.2 C25.8 97.6 7 78.5 7 53 V22.8 C7 20.6 8 18.7 10 18 Z";

const INNER_SHIELD =
  "M50 11.5 L83.5 23.2 C84.8 23.7 85.5 25 85.5 26.4 V52.5 C85.5 74 69.5 90.4 50 99.1 C30.5 90.4 14.5 74 14.5 52.5 V26.4 C14.5 25 15.2 23.7 16.5 23.2 Z";

export function Badge({
  milestone,
  tier,
  earned,
  currentStreak = 0,
  size = 86,
  showCaption = false,
  earnedDate = null,
}: BadgeProps) {
  const tierPalette = theme.badgeTiers[tier];
  const height = Math.round(size * 1.12);
  const gradId = `badgeGrad_${tier}_${milestone}_${size}_${earned ? "1" : "0"}`;
  const innerGradId = `badgeInner_${tier}_${milestone}_${size}`;
  const daysToGo = Math.max(0, milestone - currentStreak);

  const numFontSize =
    size >= 140
      ? milestone >= 100 ? 44 : 52
      : size >= 76
        ? milestone >= 100 ? 20 : 24
        : milestone >= 100 ? 12 : 14;

  const daysFontSize = size >= 140 ? 15 : size >= 76 ? 10 : 7;
  const lockSize = size >= 76 ? 12 : 9;

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.shieldBox,
          { width: size, height },
          earned
            ? {
                shadowColor:   tierPalette.color,
                shadowOffset:  { width: 0, height: 0 },
                shadowOpacity: size >= 140 ? 0.65 : 0.45,
                shadowRadius:  size >= 140 ? 28 : 12,
                elevation:     size >= 140 ? 14 : 6,
              }
            : undefined,
        ]}
      >
        {earned && (
          <View
            pointerEvents="none"
            style={[
              styles.glowAura,
              {
                width:           size * 0.85,
                height:          size * 0.85,
                borderRadius:    size * 0.425,
                backgroundColor: tierPalette.glow,
              },
            ]}
          />
        )}

        <Svg width={size} height={height} viewBox="0 0 100 112" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={tierPalette.from} stopOpacity="1" />
              <Stop offset="1" stopColor={tierPalette.to} stopOpacity="1" />
            </LinearGradient>
            <LinearGradient id={innerGradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.28" />
              <Stop offset="1" stopColor="#000000" stopOpacity="0.22" />
            </LinearGradient>
          </Defs>

          {earned ? (
            <>
              <Path d={OUTER_SHIELD} fill={`url(#${gradId})`} />
              <Path
                d={INNER_SHIELD}
                fill={`url(#${innerGradId})`}
                stroke="rgba(255,255,255,0.35)"
                strokeWidth={1.25}
              />
            </>
          ) : (
            <>
              <Path
                d={OUTER_SHIELD}
                fill={theme.colors.surfaceRaised}
                stroke={theme.colors.textFaint}
                strokeWidth={2}
                strokeOpacity={0.55}
              />
              <Path
                d={INNER_SHIELD}
                fill="none"
                stroke={theme.colors.textFaint}
                strokeWidth={1}
                strokeOpacity={0.25}
              />
            </>
          )}
        </Svg>

        {/* Center label */}
        <View style={[styles.center, { paddingBottom: height * 0.08 }]}>
          {!earned && size >= 64 && (
            <Lock
              size={lockSize}
              color={theme.colors.textFaint}
              strokeWidth={1.75}
              style={styles.lockIcon}
            />
          )}
          <AppText
            variant="heading"
            style={[
              styles.number,
              {
                fontSize:   numFontSize,
                lineHeight: numFontSize + 2,
                color:      earned ? "#FFFFFF" : theme.colors.textFaint,
              },
            ]}
          >
            {milestone}
          </AppText>
          <AppText
            variant="captionMedium"
            style={[
              styles.daysLabel,
              {
                fontSize: daysFontSize,
                color:    earned ? "rgba(255,255,255,0.88)" : theme.colors.textFaint,
              },
            ]}
          >
            days
          </AppText>
        </View>
      </View>

      {showCaption && (
        <View style={styles.captionWrap}>
          {earned ? (
            <>
              <AppText variant="captionMedium" color={tierPalette.color} style={styles.tierLabel}>
                {tierPalette.label}
              </AppText>
              {earnedDate ? (
                <AppText variant="caption" color={theme.colors.textFaint} style={styles.captionSub}>
                  {earnedDate}
                </AppText>
              ) : null}
            </>
          ) : (
            <AppText variant="caption" color={theme.colors.textFaint} style={styles.captionSub}>
              {daysToGo} {daysToGo === 1 ? "day" : "days"} to go
            </AppText>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
  },
  shieldBox: {
    alignItems:     "center",
    justifyContent: "center",
  },
  glowAura: {
    position: "absolute",
    opacity:  0.45,
  },
  center: {
    alignItems:     "center",
    justifyContent: "center",
  },
  lockIcon: {
    marginBottom: 2,
  },
  number: {
    fontFamily:         theme.fonts.heading,
    includeFontPadding: false,
    fontVariant:        ["tabular-nums"],
  },
  daysLabel: {
    fontFamily:    theme.fonts.bodySemiBold,
    letterSpacing: 0.4,
    marginTop:     -1,
  },
  captionWrap: {
    alignItems: "center",
    marginTop:  8,
    gap:        2,
  },
  tierLabel: {
    fontSize: 12,
  },
  captionSub: {
    fontSize:  11,
    textAlign: "center",
  },
});
