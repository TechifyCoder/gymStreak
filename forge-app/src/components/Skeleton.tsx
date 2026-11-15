import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View, Animated } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { theme } from "../theme";

interface SkeletonProps {
  width?:        number | `${number}%`;
  height?:       number;
  borderRadius?: number;
  style?:        object;
}

export function Skeleton({
  width        = "100%",
  height       = 20,
  borderRadius = theme.radius.sm,
  style,
}: SkeletonProps) {
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(shimmer, {
        toValue:         1,
        duration:        1200,
        useNativeDriver: true,
      }),
    ).start();
  }, [shimmer]);

  const translateX = shimmer.interpolate({
    inputRange:  [0, 1],
    outputRange: [-300, 300],
  });

  return (
    <View
      style={[
        styles.base,
        { width: width as number, height, borderRadius },
        style,
      ]}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { transform: [{ translateX }] }]}
      >
        <LinearGradient
          colors={["transparent", "rgba(255,255,255,0.055)", "transparent"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: theme.colors.surfaceRaised,
    overflow: "hidden",
  },
});

