/**
 * Small "Insights" card on StudyHomeView — shows at most 2 plain-language sentences.
 */
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { BarChart3, ChevronRight } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { theme } from "../theme";

interface StudyInsightsCardProps {
  sentences: string[];
  onPress:   () => void;
}

export function StudyInsightsCard({ sentences, onPress }: StudyInsightsCardProps) {
  const shown = sentences.slice(0, 2);
  if (shown.length === 0) return null;

  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open study insights and stats"
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <BarChart3 size={16} color={theme.colors.accent} strokeWidth={1.75} />
          <AppText style={styles.title} color={theme.colors.textMuted}>
            Insights
          </AppText>
        </View>
        <ChevronRight size={16} color={theme.colors.textFaint} strokeWidth={1.75} />
      </View>

      <View style={styles.lines}>
        {shown.map((line) => (
          <AppText key={line} style={styles.line} color={theme.colors.text}>
            {line}
          </AppText>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor:   theme.colors.surface,
    borderRadius:      theme.radius.xl,
    borderWidth:       1,
    borderColor:       theme.colors.border,
    paddingHorizontal: 16,
    paddingVertical:   14,
    gap:               8,
  },
  header: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
  },
  titleRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  title: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.caption,
  },
  lines: {
    gap: 4,
  },
  line: {
    fontFamily:  theme.fonts.bodyMedium,
    fontSize:    theme.fontSize.body,
    lineHeight:  21,
    fontVariant: ["tabular-nums"],
  },
});
