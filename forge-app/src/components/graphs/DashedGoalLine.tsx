/**
 * DashedGoalLine — pure presentational horizontal dashed goal line for VBarChart.
 */
import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Line } from "react-native-svg";

import { theme } from "../../theme";

interface DashedGoalLineProps {
  /** Height offset from the bottom of the bar plot area in pixels. */
  bottomOffset: number;
  label?:       string;
}

export function DashedGoalLine({ bottomOffset }: DashedGoalLineProps) {
  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { bottom: Math.max(0, bottomOffset) }]}
    >
      <Svg width="100%" height={2}>
        <Line
          x1="0"
          y1="1"
          x2="100%"
          y2="1"
          stroke={theme.colors.success}
          strokeWidth={1.5}
          strokeDasharray="6 4"
          strokeOpacity={0.75}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left:     0,
    right:    0,
    height:   2,
    zIndex:   2,
  },
});
