import React from "react";
import { StyleSheet, View } from "react-native";
import { AlertCircle } from "lucide-react-native";
import { theme } from "../theme";
import { AppText } from "./AppText";
import { SecondaryButton } from "./SecondaryButton";

interface ErrorStateProps {
  title?:      string;
  message?:    string;
  retryLabel?: string;
  onRetry?:    () => void;
}

export function ErrorState({
  title      = "Something went wrong",
  message,
  retryLabel = "Try again",
  onRetry,
}: ErrorStateProps) {
  return (
    <View style={styles.container}>
      <View style={styles.iconWrap}>
        <AlertCircle size={40} color={theme.colors.danger} strokeWidth={1.75} />
      </View>
      <AppText variant="title" style={styles.title}>
        {title}
      </AppText>
      {message ? (
        <AppText variant="body" color={theme.colors.textMuted} style={styles.message}>
          {message}
        </AppText>
      ) : null}
      {onRetry ? (
        <View style={styles.action}>
          <SecondaryButton onPress={onRetry}>{retryLabel}</SecondaryButton>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex:            1,
    alignItems:      "center",
    justifyContent:  "center",
    padding:         theme.screenPadding,
    gap:             12,
  },
  iconWrap: {
    width:           72,
    height:          72,
    borderRadius:    36,
    backgroundColor: "rgba(255, 92, 92, 0.12)",
    alignItems:      "center",
    justifyContent:  "center",
    marginBottom:    4,
  },
  title: {
    textAlign: "center",
  },
  message: {
    textAlign: "center",
    lineHeight: 22,
  },
  action: {
    marginTop: 8,
    width:     "100%",
  },
});

