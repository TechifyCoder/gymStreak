import React from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { theme } from "../theme";

interface ScreenProps {
  children:  React.ReactNode;
  scroll?:   boolean;
  padding?:  boolean;
  style?:    ViewStyle;
  /** Extra padding at the bottom (useful for button footers) */
  footerPad?: number;
}

export function Screen({
  children,
  scroll    = false,
  padding   = true,
  style,
  footerPad = 0,
}: ScreenProps) {
  const inner = (
    <View
      style={[
        styles.inner,
        padding && styles.padded,
        footerPad > 0 && { paddingBottom: footerPad },
        style,
      ]}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  inner: {
    flex: 1,
  },
  padded: {
    paddingHorizontal: theme.screenPadding,
  },
  scroll: {
    flexGrow: 1,
  },
});

