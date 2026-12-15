import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { theme } from "../theme";
import { AppText } from "./AppText";

interface CacheStatusBannerProps {
  /** True while a background refetch is running on top of cached data. */
  isFetching: boolean;
  /** True when the last refetch failed after all retries (with cached data shown). */
  isError: boolean;
}

/**
 * Small muted inline banner shown only when cached data is already on screen:
 * - "Updating..." while refetching
 * - "Showing saved data" if refetch failed after all retries
 */
export function CacheStatusBanner({ isFetching, isError }: CacheStatusBannerProps) {
  if (!isFetching && !isError) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.pill}>
        {isFetching ? (
          <ActivityIndicator size="small" color={theme.colors.textFaint} style={styles.spinner} />
        ) : (
          <View style={styles.dot} />
        )}
        <AppText variant="caption" color={theme.colors.textFaint}>
          {isFetching ? "Updating..." : "Showing saved data"}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    marginBottom: 16,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  spinner: {
    transform: [{ scale: 0.65 }],
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.textFaint,
  },
});
