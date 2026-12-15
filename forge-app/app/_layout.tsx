import { useEffect } from "react";
import { Stack } from "expo-router";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useFonts } from "expo-font";
import {
  Sora_600SemiBold,
  Sora_700Bold,
} from "@expo-google-fonts/sora";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from "@expo-google-fonts/inter";
import * as SplashScreen from "expo-splash-screen";
import { GoogleSignin } from "@react-native-google-signin/google-signin";
import { AuthProvider } from "../src/auth/AuthContext";
import { warmUpServer } from "../src/api/client";
import { ensureReminderChannel } from "../src/reminders/reminderService";
import {
  APP_VERSION,
  CACHE_MAX_AGE_MS,
  asyncStoragePersister,
  queryClient,
  shouldPersistQuery,
} from "../src/lib/queryClient";

// Prevent the native splash from hiding until we're ready
SplashScreen.preventAutoHideAsync();

// Configure Google Sign-In once at module load
GoogleSignin.configure({
  webClientId: process.env["EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID"] ?? "",
  scopes: ["profile", "email"],
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Sora_700Bold,
    Sora_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });

  useEffect(() => {
    // Fire-and-forget warm-up before login finishes (70s timeout, errors ignored)
    warmUpServer();
    // Create Android daily-reminder notification channel (HIGH importance)
    void ensureReminderChannel();
  }, []);

  useEffect(() => {
    // Hide splash once fonts loaded (or failed — still show the app)
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  // Block render until fonts are ready so there's no FOUT
  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister: asyncStoragePersister,
          maxAge: CACHE_MAX_AGE_MS,
          buster: APP_VERSION,
          dehydrateOptions: {
            shouldDehydrateQuery: shouldPersistQuery,
          },
        }}
      >
        <AuthProvider>
          <Stack screenOptions={{ headerShown: false, animation: "fade" }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(app)" />
          </Stack>
        </AuthProvider>
      </PersistQueryClientProvider>
    </GestureHandlerRootView>
  );
}

