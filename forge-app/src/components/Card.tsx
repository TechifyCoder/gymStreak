import React from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../theme";

interface CardProps {
  children: React.ReactNode;
  style?:   object;
  /** Override the gradient start color (default surfaceRaised) */
  gradientFrom?: string;
}

export function Card({ children, style, gradientFrom }: CardProps) {
  return (
    <View style={[styles.container, style]}>
      <LinearGradient
        colors={[gradientFrom ?? theme.colors.surfaceRaised, theme.colors.surface]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.xl }]}
      />
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius:   theme.radius.xl,
    borderWidth:    1,
    borderColor:    theme.colors.border,
    overflow:       "hidden",
    backgroundColor: theme.colors.surface, // fallback if LinearGradient isn't ready
  },
  content: {
    padding: 20,
  },
});

