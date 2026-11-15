import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "../src/auth/AuthContext";
import { theme } from "../src/theme";

/**
 * Boot screen — invisible to the user.
 * Checks persisted session and routes to the right group.
 */
export default function BootScreen() {
  const { isLoading, user } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.root}>
        <ActivityIndicator color={theme.colors.accent} size="small" />
      </View>
    );
  }

  return <Redirect href={user ? "/(app)/" : "/(auth)/login"} />;
}

const styles = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: theme.colors.background,
    alignItems:      "center",
    justifyContent:  "center",
  },
});

