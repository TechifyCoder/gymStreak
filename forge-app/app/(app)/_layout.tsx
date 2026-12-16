import { Tabs } from "expo-router";
import { StyleSheet, View, Pressable } from "react-native";
import { Home, Calendar, User } from "lucide-react-native";
import { theme } from "../../src/theme";
import { AppText } from "../../src/components/AppText";
import { useOfflineCheckinSync } from "../../src/checkin/useOfflineCheckinSync";
import { useReminderSync } from "../../src/reminders/useReminderSync";
import { useStudySync } from "../../src/study/useStudySync";
import { useWidgetSync } from "../../src/widget/useWidgetSync";

// ─── Custom tab bar ───────────────────────────────────────────────────────────

const VISIBLE_TABS = new Set(["index", "history", "profile"]);

function TabBar({ state, descriptors, navigation }: any) {
  const activeRoute = state.routes[state.index];
  if (!activeRoute || !VISIBLE_TABS.has(activeRoute.name)) {
    return null;
  }

  const visibleRoutes = state.routes.filter((route: any) =>
    VISIBLE_TABS.has(route.name),
  );

  return (
    <View style={styles.tabBar}>
      {visibleRoutes.map((route: any) => {
        const { options } = descriptors[route.key];
        void options;
        const isFocused = activeRoute.key === route.key;

        const icon = (() => {
          const color = isFocused ? theme.colors.accent : theme.colors.textFaint;
          const size = 22;
          const sw = 1.75;
          switch (route.name) {
            case "index": return <Home size={size} color={color} strokeWidth={sw} />;
            case "history": return <Calendar size={size} color={color} strokeWidth={sw} />;
            case "profile": return <User size={size} color={color} strokeWidth={sw} />;
            default: return <Home size={size} color={color} strokeWidth={sw} />;
          }
        })();

        const label = route.name === "index" ? "Home"
          : route.name === "history" ? "History"
            : "Profile";

        const onPress = () => {
          if (!isFocused) navigation.navigate(route.name);
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            style={styles.tab}
            android_ripple={{ color: "rgba(255,122,26,0.08)", radius: 32 }}
          >
            {icon}
            <AppText
              variant="caption"
              style={[
                styles.tabLabel,
                { color: isFocused ? theme.colors.accent : theme.colors.textFaint },
              ]}
            >
              {label}
            </AppText>
            {isFocused && <View style={styles.activeDot} />}
          </Pressable>
        );
      })}
    </View>
  );
}

export default function AppLayout() {
  useReminderSync();
  useWidgetSync();
  useStudySync();
  useOfflineCheckinSync();

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="history" options={{ title: "History" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
      {/* Modal screens — no tab */}
      <Tabs.Screen
        name="set-gym-location"
        options={{ href: null, headerShown: false }}
      />
      <Tabs.Screen
        name="checkin"
        options={{ href: null, headerShown: false, presentation: "fullScreenModal" } as any}
      />
      <Tabs.Screen
        name="badges"
        options={{ href: null, headerShown: false }}
      />
      <Tabs.Screen
        name="stats"
        options={{ href: null, headerShown: false }}
      />
      <Tabs.Screen
        name="milestone"
        options={{ href: null, headerShown: false, presentation: "fullScreenModal" } as any}
      />
      <Tabs.Screen
        name="study-session"
        options={{ href: null, headerShown: false, presentation: "fullScreenModal" } as any}
      />
      <Tabs.Screen
        name="practice-timer"
        options={{ href: null, headerShown: false, presentation: "fullScreenModal" } as any}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingBottom: 12,
    paddingTop: 10,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 2,
    position: "relative",
  },
  tabLabel: {
    fontSize: 10,
    letterSpacing: 0.3,
  },
  activeDot: {
    position: "absolute",
    bottom: -6,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.accent,
  },
});
