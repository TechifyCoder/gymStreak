import React from "react";
import { Text, type TextStyle, type StyleProp } from "react-native";
import { theme } from "../theme";

// ─── Variants ─────────────────────────────────────────────────────────────────

type Variant =
  | "hero"
  | "heading"
  | "headingSemi"
  | "title"
  | "titleLg"
  | "body"
  | "bodyMedium"
  | "bodySemiBold"
  | "caption"
  | "captionMedium";

const presets: Record<Variant, TextStyle> = {
  hero: {
    fontFamily: theme.fonts.heading,
    fontSize:   theme.fontSize.hero,
    color:      theme.colors.text,
    fontVariant: ["tabular-nums"],
    letterSpacing: -2,
  },
  heading: {
    fontFamily: theme.fonts.heading,
    fontSize:   48,
    color:      theme.colors.text,
    letterSpacing: -1,
  },
  headingSemi: {
    fontFamily: theme.fonts.headingSemi,
    fontSize:   theme.fontSize.display,
    color:      theme.colors.text,
    letterSpacing: -0.5,
  },
  title: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.title,
    color:      theme.colors.text,
  },
  titleLg: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.titleLg,
    color:      theme.colors.text,
  },
  body: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.body,
    color:      theme.colors.text,
  },
  bodyMedium: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.body,
    color:      theme.colors.text,
  },
  bodySemiBold: {
    fontFamily: theme.fonts.bodySemiBold,
    fontSize:   theme.fontSize.body,
    color:      theme.colors.text,
  },
  caption: {
    fontFamily: theme.fonts.body,
    fontSize:   theme.fontSize.caption,
    color:      theme.colors.textMuted,
  },
  captionMedium: {
    fontFamily: theme.fonts.bodyMedium,
    fontSize:   theme.fontSize.captionLg,
    color:      theme.colors.textMuted,
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

interface AppTextProps {
  variant?:      Variant;
  style?:        StyleProp<TextStyle>;
  children:      React.ReactNode;
  numberOfLines?: number;
  color?:        string;
}

export function AppText({
  variant = "body",
  style,
  children,
  numberOfLines,
  color,
}: AppTextProps) {
  return (
    <Text
      style={[presets[variant], color ? { color } : undefined, style]}
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={1.3}
    >
      {children}
    </Text>
  );
}

