import React from "react";
import { StyleSheet, View } from "react-native";
import { theme } from "../theme";
import { AppText } from "./AppText";

interface EmptyStateProps {
  icon?:    React.ReactNode;
  title:    string;
  message?: string;
}

export function EmptyState({ icon, title, message }: EmptyStateProps) {
  return (
    <View style={styles.container}>
      {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
      <AppText variant="title" style={styles.title}>
        {title}
      </AppText>
      {message ? (
        <AppText variant="body" color={theme.colors.textMuted} style={styles.message}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex:           1,
    alignItems:     "center",
    justifyContent: "center",
    padding:        theme.screenPadding,
    gap:            12,
  },
  iconWrap: {
    marginBottom: 4,
  },
  title: {
    textAlign: "center",
  },
  message: {
    textAlign:  "center",
    lineHeight: 22,
  },
});

