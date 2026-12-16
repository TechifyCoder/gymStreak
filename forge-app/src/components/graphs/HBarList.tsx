/**
 * HBarList — horizontal bars with 250ms width animation.
 * Used for the last-6-months graph (newest month at top).
 */
import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { theme } from "../../theme";
import { AppText } from "../AppText";

export interface HBarItem {
  key:                string;
  label:              string;
  value:              number;
  max:                number;
  rightLabel:         string;
  accessibilityLabel: string;
}

interface HBarListProps {
  items:              HBarItem[];
  accessibilityLabel: string;
}

export function HBarList({ items, accessibilityLabel }: HBarListProps) {
  return (
    <View style={styles.list} accessibilityLabel={accessibilityLabel}>
      {items.map((item) => (
        <HBarRow key={item.key} item={item} />
      ))}
    </View>
  );
}

function HBarRow({ item }: { item: HBarItem }) {
  const ratio = item.max > 0 ? Math.max(0, Math.min(1, item.value / item.max)) : 0;
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue:         ratio,
      duration:        250,
      useNativeDriver: false,
    }).start();
  }, [ratio, anim]);

  const widthInterpolated = anim.interpolate({
    inputRange:  [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <View style={styles.row} accessible accessibilityLabel={item.accessibilityLabel}>
      <AppText style={styles.monthLabel} color={theme.colors.text}>
        {item.label}
      </AppText>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, { width: widthInterpolated }]} />
      </View>
      <AppText style={styles.rightLabel} color={theme.colors.textMuted} numberOfLines={1}>
        {item.rightLabel}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  monthLabel: {
    width:      36,
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.caption,
  },
  track: {
    flex:            1,
    height:          10,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  fill: {
    height:          "100%",
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.success,
  },
  rightLabel: {
    minWidth:    84,
    textAlign:   "right",
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
});
