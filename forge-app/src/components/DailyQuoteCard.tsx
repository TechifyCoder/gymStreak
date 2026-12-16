/**
 * DailyQuoteCard — calm, borderless quote with a 3px ember bar on the left.
 * Safely loads src/data/quotes.json; malformed or empty data hides the card.
 */
import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";

import { pickDailyQuote, type QuoteHabit } from "../copy/quotes";
import { todayDateIST } from "../hooks/useMonthHistory";
import { theme } from "../theme";
import { AppText } from "./AppText";

function loadRawQuotes(): unknown {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("../data/quotes.json") as unknown;
  } catch (err) {
    console.warn("[quotes] failed to load quotes.json:", String(err));
    return [];
  }
}

interface DailyQuoteCardProps {
  habit: QuoteHabit;
}

export function DailyQuoteCard({ habit }: DailyQuoteCardProps) {
  const quote = useMemo(() => {
    try {
      return pickDailyQuote(loadRawQuotes(), habit, todayDateIST());
    } catch (err) {
      console.warn("[quotes] failed to pick daily quote:", String(err));
      return null;
    }
  }, [habit]);

  if (!quote) return null;

  return (
    <View style={styles.row}>
      <View style={styles.bar} />
      <View style={styles.textCol}>
        <AppText style={styles.quoteText} numberOfLines={3}>
          {quote.text}
        </AppText>
        {quote.author ? (
          <AppText style={styles.authorText} color={theme.colors.textMuted} numberOfLines={1}>
            {quote.author}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection:     "row",
    alignItems:        "stretch",
    gap:               12,
    paddingHorizontal: 4,
    paddingVertical:   4,
  },
  bar: {
    width:           3,
    borderRadius:    theme.radius.full,
    backgroundColor: theme.colors.accent,
  },
  textCol: {
    flex: 1,
    gap:  4,
  },
  quoteText: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.body,
    lineHeight: 22,
    color:      theme.colors.text,
  },
  authorText: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
  },
});
