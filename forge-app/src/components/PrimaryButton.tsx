import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { theme } from "../theme";
import { AppText } from "./AppText";

interface PrimaryButtonProps {
  onPress:   () => void;
  children:  React.ReactNode;
  loading?:  boolean;
  disabled?: boolean;
  icon?:     React.ReactNode;
  fullWidth?: boolean;
}

export function PrimaryButton({
  onPress,
  children,
  loading   = false,
  disabled  = false,
  icon,
  fullWidth = true,
}: PrimaryButtonProps) {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withTiming(0.97, { duration: 100 });
  };

  const handlePressOut = () => {
    scale.value = withTiming(1, { duration: 150 });
  };

  const handlePress = () => {
    if (!loading && !disabled) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onPress();
    }
  };

  return (
    <Animated.View style={[animStyle, styles.glow, fullWidth && styles.fullWidth]}>
      <Pressable
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={loading || disabled}
        style={[styles.button, (loading || disabled) && styles.disabled]}
      >
        {loading ? (
          <ActivityIndicator color={theme.colors.text} size="small" />
        ) : (
          <View style={styles.row}>
            {icon ? <View style={styles.iconSlot}>{icon}</View> : null}
            <AppText variant="bodySemiBold" style={styles.label}>
              {children}
            </AppText>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  glow: {
    // Ember glow — only noticeable in dark context
    shadowColor:   theme.colors.accent,
    shadowOffset:  { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius:  20,
    elevation:     10,
    borderRadius:  theme.radius.lg,
  },
  fullWidth: {
    alignSelf: "stretch",
  },
  button: {
    backgroundColor: theme.colors.accent,
    borderRadius:    theme.radius.lg,
    height:          56,
    alignItems:      "center",
    justifyContent:  "center",
    paddingHorizontal: 24,
  },
  disabled: {
    opacity: 0.55,
  },
  row: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           10,
  },
  iconSlot: {
    // tight alignment with text baseline
  },
  label: {
    color:       theme.colors.text,
    fontSize:    theme.fontSize.bodyLg,
    letterSpacing: 0.1,
  },
});

