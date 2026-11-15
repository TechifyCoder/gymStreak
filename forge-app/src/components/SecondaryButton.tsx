import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { theme } from "../theme";
import { AppText } from "./AppText";

interface SecondaryButtonProps {
  onPress:   () => void;
  children:  React.ReactNode;
  loading?:  boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?:    ViewStyle;
}

export function SecondaryButton({
  onPress,
  children,
  loading   = false,
  disabled  = false,
  fullWidth = true,
  style,
}: SecondaryButtonProps) {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn  = () => { scale.value = withTiming(0.97, { duration: 100 }); };
  const handlePressOut = () => { scale.value = withTiming(1,    { duration: 150 }); };

  const handlePress = () => {
    if (!loading && !disabled) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onPress();
    }
  };

  return (
    <Animated.View style={[animStyle, fullWidth && styles.fullWidth, style]}>
      <Pressable
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={loading || disabled}
        style={[styles.button, (loading || disabled) && styles.disabled]}
      >
        {loading ? (
          <ActivityIndicator color={theme.colors.accent} size="small" />
        ) : (
          <AppText variant="bodySemiBold" style={styles.label}>
            {children}
          </AppText>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fullWidth: {
    alignSelf: "stretch",
  },
  button: {
    borderRadius:    theme.radius.lg,
    height:          52,
    alignItems:      "center",
    justifyContent:  "center",
    paddingHorizontal: 24,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    color:     theme.colors.textMuted,
    fontSize:  theme.fontSize.body,
  },
});

