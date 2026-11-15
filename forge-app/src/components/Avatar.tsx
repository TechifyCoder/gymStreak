import React, { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { User } from "lucide-react-native";
import { theme } from "../theme";

interface AvatarProps {
  uri?:  string | null;
  name?: string | null;
  size?: number;
}

export function Avatar({ uri, name, size = 40 }: AvatarProps) {
  const [error, setError] = useState(false);

  const initials = name
    ?.trim()
    .split(/\s+/)
    .map((s) => s[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const circleStyle = {
    width:        size,
    height:       size,
    borderRadius: size / 2,
  } as const;

  if (uri && !error) {
    return (
      <Image
        source={{ uri }}
        style={[styles.image, circleStyle]}
        onError={() => setError(true)}
      />
    );
  }

  return (
    <View style={[styles.fallback, circleStyle]}>
      {initials ? (
        <Text
          style={[
            styles.initials,
            { fontSize: size * 0.36 },
          ]}
        >
          {initials}
        </Text>
      ) : (
        <User
          size={size * 0.46}
          color={theme.colors.textMuted}
          strokeWidth={1.75}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    backgroundColor: theme.colors.surfaceRaised,
  },
  fallback: {
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
  },
  initials: {
    fontFamily: theme.fonts.bodySemiBold,
    color:      theme.colors.textMuted,
  },
});

