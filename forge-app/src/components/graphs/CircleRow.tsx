/**
 * CircleRow — labeled rows of 7 circular DayCells (Mon to Sun) reusing C1 DayCell.
 * Pure presentational; no data fetching inside.
 */
import React, { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { theme } from "../../theme";
import type { HistoryDayStatus } from "../../types/api";
import { AppText } from "../AppText";
import { DayCell } from "../DayCell";

const WEEKDAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"] as const;

export interface CircleRowEntry {
  label:       string;
  statuses:    HistoryDayStatus[];
  todayIndex?: number; // 0..6 when today is inside this row
}

interface CircleRowProps {
  rows:               CircleRowEntry[];
  accessibilityLabel: string;
}

function statusWord(status: HistoryDayStatus, isToday: boolean): string {
  if (status === "done") return "done";
  if (status === "grace") return "free pass";
  if (status === "missed") return "missed";
  if (status === "rest") return "rest";
  return isToday ? "today" : "no record";
}

export function CircleRow({ rows, accessibilityLabel }: CircleRowProps) {
  const { width } = useWindowDimensions();
  const [selected, setSelected] = useState<{ row: string; idx: number; text: string } | null>(null);

  // Reserve 32px screen padding + 32px card padding + 64px left label + 6 gaps of 4px
  const available = width - 32 - 32 - 64 - 6 * 4;
  const diameter = Math.max(24, Math.min(34, Math.floor(available / 7)));

  return (
    <View style={styles.wrap} accessible={false} accessibilityLabel={accessibilityLabel}>
      {/* Day initials header */}
      <View style={styles.row}>
        <View style={styles.labelCol} />
        <View style={styles.circlesRow}>
          {WEEKDAY_INITIALS.map((init, i) => (
            <View key={i} style={{ width: diameter, alignItems: "center" }}>
              <AppText style={styles.headerText} color={theme.colors.textMuted}>
                {init}
              </AppText>
            </View>
          ))}
        </View>
      </View>

      {rows.map((row) => (
        <View key={row.label} style={styles.row}>
          <View style={styles.labelCol}>
            <AppText style={styles.rowLabel} color={theme.colors.textMuted} numberOfLines={1}>
              {row.label}
            </AppText>
          </View>
          <View style={styles.circlesRow}>
            {Array.from({ length: 7 }).map((_, idx) => {
              const status = row.statuses[idx] ?? "none";
              const isToday = row.todayIndex === idx;
              const isSel = selected?.row === row.label && selected.idx === idx;
              const desc = `${row.label}, ${WEEKDAY_INITIALS[idx]} — ${statusWord(status, isToday)}`;
              return (
                <Pressable
                  key={idx}
                  onPress={() => setSelected({ row: row.label, idx, text: desc })}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={desc}
                >
                  <DayCell
                    status={status}
                    diameter={diameter}
                    isToday={isToday}
                    isSelected={isSel}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      {selected && (
        <AppText style={styles.readout} color={theme.colors.textMuted} numberOfLines={1}>
          {selected.text}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  row: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           8,
  },
  labelCol: {
    width: 64,
  },
  rowLabel: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
  },
  circlesRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           4,
  },
  headerText: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.caption,
  },
  readout: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
    marginTop:  4,
  },
});
