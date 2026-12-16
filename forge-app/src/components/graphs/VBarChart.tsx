/**
 * VBarChart — vertical bar chart with 250ms height animation and optional DashedGoalLine.
 * Used for Gym Time of day (4 bars), Gym Best day (7 bars), and Study Last 14 days (14 bars).
 */
import React, { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";

import { theme } from "../../theme";
import { AppText } from "../AppText";
import { DashedGoalLine } from "./DashedGoalLine";

export interface VBarItem {
  key:                string;
  label:              string;
  value:              number;
  displayValue?:      string; // top label (omit for compact 14-day bars; shown on tap)
  highlight?:         boolean; // green fill when true (tallest or reached goal)
  tapReadout?:        string;
  accessibilityLabel: string;
}

interface VBarChartProps {
  items:              VBarItem[];
  maxValue?:          number;
  goalValue?:         number;
  chartHeight?:       number;
  showValuesOnTop?:   boolean;
  accessibilityLabel: string;
}

export function VBarChart({
  items,
  maxValue,
  goalValue,
  chartHeight = 112,
  showValuesOnTop = true,
  accessibilityLabel,
}: VBarChartProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const computedMax = Math.max(
    1,
    maxValue ?? 0,
    goalValue ?? 0,
    ...items.map((i) => i.value),
  );
  const goalOffset =
    goalValue !== undefined && goalValue > 0
      ? Math.round((Math.min(goalValue, computedMax) / computedMax) * chartHeight)
      : null;

  const selectedItem = items.find((i) => i.key === selectedKey) ?? null;

  return (
    <View style={styles.wrap} accessibilityLabel={accessibilityLabel}>
      <View style={[styles.plotArea, { height: chartHeight + (showValuesOnTop ? 20 : 4) }]}>
        {goalOffset !== null && <DashedGoalLine bottomOffset={goalOffset} />}

        <View style={styles.barsRow}>
          {items.map((item) => (
            <VBarColumn
              key={item.key}
              item={item}
              computedMax={computedMax}
              chartHeight={chartHeight}
              showValuesOnTop={showValuesOnTop}
              isSelected={selectedKey === item.key}
              onPress={() => setSelectedKey(item.key)}
            />
          ))}
        </View>
      </View>

      {/* Bottom x-axis labels */}
      <View style={styles.labelsRow}>
        {items.map((item) => (
          <View key={item.key} style={styles.labelCol}>
            <AppText
              style={styles.xLabel}
              color={item.highlight ? theme.colors.text : theme.colors.textMuted}
              numberOfLines={1}
            >
              {item.label}
            </AppText>
          </View>
        ))}
      </View>

      {selectedItem && (
        <AppText style={styles.readout} color={theme.colors.textMuted} numberOfLines={1}>
          {selectedItem.tapReadout ?? `${selectedItem.label}: ${selectedItem.displayValue ?? selectedItem.value}`}
        </AppText>
      )}
    </View>
  );
}

function VBarColumn({
  item,
  computedMax,
  chartHeight,
  showValuesOnTop,
  isSelected,
  onPress,
}: {
  item:            VBarItem;
  computedMax:     number;
  chartHeight:     number;
  showValuesOnTop: boolean;
  isSelected:      boolean;
  onPress:         () => void;
}) {
  const targetHeight =
    item.value > 0
      ? Math.max(4, Math.round((Math.min(item.value, computedMax) / computedMax) * chartHeight))
      : 2;

  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue:         targetHeight,
      duration:        250,
      useNativeDriver: false,
    }).start();
  }, [targetHeight, anim]);

  return (
    <Pressable
      style={styles.barCol}
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={item.accessibilityLabel}
    >
      {showValuesOnTop && (
        <AppText
          style={styles.valLabel}
          color={item.highlight ? theme.colors.success : theme.colors.textMuted}
          numberOfLines={1}
        >
          {item.displayValue ?? String(item.value)}
        </AppText>
      )}
      <Animated.View
        style={[
          styles.barFill,
          {
            height:          anim,
            backgroundColor: item.highlight ? theme.colors.success : theme.colors.surfaceRaised,
            borderColor:     isSelected
              ? theme.colors.accent
              : item.highlight
                ? theme.colors.success
                : theme.colors.border,
            borderWidth: isSelected ? 2 : 1,
          },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  plotArea: {
    position:       "relative",
    justifyContent: "flex-end",
  },
  barsRow: {
    flexDirection:  "row",
    alignItems:     "flex-end",
    justifyContent: "space-between",
    gap:            4,
    zIndex:         1,
  },
  barCol: {
    flex:           1,
    alignItems:     "center",
    justifyContent: "flex-end",
    gap:            4,
    minHeight:      44,
  },
  valLabel: {
    fontFamily:  theme.fonts.bodyMedium,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  barFill: {
    width:        "72%",
    borderRadius: theme.radius.full,
  },
  labelsRow: {
    flexDirection:  "row",
    justifyContent: "space-between",
    gap:            4,
  },
  labelCol: {
    flex:       1,
    alignItems: "center",
  },
  xLabel: {
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    fontVariant: ["tabular-nums"],
  },
  readout: {
    fontFamily:  theme.fonts.body,
    fontSize:    theme.fontSize.caption,
    textAlign:   "center",
    fontVariant: ["tabular-nums"],
  },
});
