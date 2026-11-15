import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Flame } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import {
  GoogleSignin,
  isSuccessResponse,
  isErrorWithCode,
  statusCodes,
} from "@react-native-google-signin/google-signin";
import { router } from "expo-router";

import { theme } from "../../src/theme";
import { AppText } from "../../src/components/AppText";
import { GoogleIcon } from "../../src/components/icons/GoogleIcon";
import { ApiError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";

// ─── State machine ────────────────────────────────────────────────────────────

type LoginPhase =
  | "idle"
  | "google"       // Google picker is open
  | "api"          // Sending idToken to backend
  | "sleeping"     // Server cold-start: retrying
  | "error";

export default function LoginScreen() {
  const auth = useAuth();

  const [phase, setPhase] = useState<LoginPhase>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ── Entrance animations (Animated API — no Reanimated needed here) ──────────
  const topOpacity    = useRef(new Animated.Value(0)).current;
  const topTranslateY = useRef(new Animated.Value(28)).current;
  const botOpacity    = useRef(new Animated.Value(0)).current;
  const botTranslateY = useRef(new Animated.Value(28)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(topOpacity,    { toValue: 1, duration: 700, delay: 80,  useNativeDriver: true }),
      Animated.timing(topTranslateY, { toValue: 0, duration: 700, delay: 80,  useNativeDriver: true }),
      Animated.timing(botOpacity,    { toValue: 1, duration: 700, delay: 240, useNativeDriver: true }),
      Animated.timing(botTranslateY, { toValue: 0, duration: 700, delay: 240, useNativeDriver: true }),
    ]).start();
  }, [topOpacity, topTranslateY, botOpacity, botTranslateY]);

  // ── Google Sign-In flow ──────────────────────────────────────────────────────
  const handleSignIn = async () => {
    if (phase !== "idle" && phase !== "error") return;
    setErrorMsg(null);

    try {
      setPhase("google");

      // Step 1 — Play Services check
      console.warn("[login] step 1: checking Play Services…");
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      console.warn("[login] step 1: Play Services OK");

      // Step 2 — Google account picker
      console.warn("[login] step 2: opening GoogleSignin.signIn()…");
      const response = await GoogleSignin.signIn();
      console.warn(
        "[login] step 2: response.type =", response.type,
        "| has data:", response.data != null,
        "| has idToken:", response.data != null && response.data.idToken != null,
      );

      if (!isSuccessResponse(response)) {
        // User dismissed the picker — not an error
        console.warn("[login] step 2: sign-in cancelled by user");
        setPhase("idle");
        return;
      }

      const idToken = response.data.idToken;
      if (!idToken) {
        // webClientId not configured → Google returns null idToken
        console.warn("[login] step 2: idToken is null — check webClientId in GoogleSignin.configure()");
        throw new Error("Google did not return an ID token. Check webClientId configuration.");
      }
      console.warn("[login] step 2: idToken received (not logged for security)");

      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      // ── Send to backend (with one cold-start retry) ──────────────────────────
      setPhase("api");

      try {
        await auth.signIn(idToken);
      } catch (err) {
        const code = err instanceof ApiError ? err.code : "?";
        const msg  = err instanceof Error   ? err.message : String(err);
        console.warn("[login] step 3: auth.signIn() threw — code:", code, "| message:", msg, "| raw:", String(err));

        if (err instanceof ApiError && err.code === "TIMEOUT") {
          // Render cold-start: wait 8 s then retry once
          console.warn("[login] step 3: TIMEOUT — waiting 8 s before retry…");
          setPhase("sleeping");
          await sleep(8_000);
          console.warn("[login] step 3: retrying auth.signIn()…");
          await auth.signIn(idToken);
          console.warn("[login] step 3: retry succeeded");
        } else {
          throw err;
        }
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(app)/");
    } catch (err) {
      // Always log the full error — this is what was being swallowed
      const errCode = isErrorWithCode(err) ? String(err.code) : (err instanceof ApiError ? err.code : "none");
      const errMsg  = err instanceof Error ? err.message : String(err);
      console.warn("[login] CATCH — code:", errCode, "| message:", errMsg, "| raw:", String(err));

      if (isErrorWithCode(err)) {
        if (
          err.code === statusCodes.SIGN_IN_CANCELLED ||
          err.code === statusCodes.IN_PROGRESS
        ) {
          console.warn("[login] cancelled or in-progress — returning to idle");
          setPhase("idle");
          return;
        }
        if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
          setErrorMsg(`Google Play Services is not available (code: ${String(err.code)})`);
          setPhase("error");
          return;
        }
        // Any other Google error code — surface it
        setErrorMsg(`Sign-in failed (code: ${String(err.code)})`);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        setPhase("error");
        return;
      }

      // ApiError or generic Error
      const displayMsg =
        err instanceof ApiError
          ? `${err.message} (code: ${err.code})`
          : `Sign-in failed. Please try again. (${errMsg})`;
      setErrorMsg(displayMsg);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setPhase("error");
    }
  };

  // ── Button label & loading state ────────────────────────────────────────────
  const isLoading = phase === "google" || phase === "api" || phase === "sleeping";
  const buttonLabel =
    phase === "google"   ? "Opening Google…"      :
    phase === "api"      ? "Signing in…"           :
    phase === "sleeping" ? "Waking up server…"     :
    "Continue with Google";

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom", "left", "right"]}>
      <StatusBar style="light" />

      {/* ── Ember radial glow behind logo ──────────────────────────────── */}
      <View style={styles.glowAnchor} pointerEvents="none">
        <LinearGradient
          colors={["rgba(255,122,26,0.22)", "rgba(255,122,26,0.06)", "transparent"]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.glowGradient}
        />
      </View>

      {/* ── Top section: logo + wordmark + tagline ─────────────────────── */}
      <Animated.View
        style={[
          styles.topSection,
          { opacity: topOpacity, transform: [{ translateY: topTranslateY }] },
        ]}
      >
        {/* Logo mark */}
        <View style={styles.logoWrap}>
          <View style={styles.logoBox}>
            <Flame size={34} color={theme.colors.accent} strokeWidth={1.75} />
          </View>
        </View>

        {/* Wordmark */}
        <AppText variant="heading" style={styles.wordmark}>
          FORGE
        </AppText>

        {/* Tagline */}
        <AppText variant="body" color={theme.colors.textMuted} style={styles.tagline}>
          Show up every day.{"\n"}Build the flame.
        </AppText>
      </Animated.View>

      {/* ── Bottom section: button + legal ─────────────────────────────── */}
      <Animated.View
        style={[
          styles.bottomSection,
          { opacity: botOpacity, transform: [{ translateY: botTranslateY }] },
        ]}
      >
        {/* Error message */}
        {errorMsg ? (
          <View style={styles.errorBanner}>
            <AppText
              variant="captionMedium"
              color={theme.colors.danger}
              style={styles.errorText}
            >
              {errorMsg}
            </AppText>
          </View>
        ) : null}

        {/* Sleeping-server notice */}
        {phase === "sleeping" ? (
          <View style={styles.sleepBanner}>
            <AppText variant="captionMedium" color={theme.colors.textMuted} style={styles.sleepText}>
              The server is waking up — just a moment…
            </AppText>
          </View>
        ) : null}

        {/* Google sign-in button */}
        <SignInButton
          label={buttonLabel}
          loading={isLoading}
          onPress={handleSignIn}
        />

        {/* Legal */}
        <AppText variant="caption" style={styles.legal}>
          By continuing you agree to our Terms of Service and Privacy Policy.
        </AppText>
      </Animated.View>
    </SafeAreaView>
  );
}

// ─── Custom Google Sign-In button ─────────────────────────────────────────────
// (using Animated API for the press scale — matches PrimaryButton feel)

function SignInButton({
  label,
  loading,
  onPress,
}: {
  label:    string;
  loading:  boolean;
  onPress:  () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const pressIn  = () => Animated.timing(scale, { toValue: 0.97, duration: 100, useNativeDriver: true }).start();
  const pressOut = () => Animated.timing(scale, { toValue: 1,    duration: 150, useNativeDriver: true }).start();

  return (
    <Animated.View style={[styles.googleBtn, { transform: [{ scale }] }]}>
      <Pressable
        onPress={onPress}
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={loading}
        style={styles.googleBtnInner}
        android_ripple={{ color: "rgba(255,255,255,0.05)", borderless: false }}
      >
        {loading ? (
          <View style={styles.googleBtnRow}>
            <View style={styles.googleIconSlot} />
            <AppText variant="bodySemiBold" color={theme.colors.textMuted} style={styles.googleBtnLabel}>
              {label}
            </AppText>
          </View>
        ) : (
          <View style={styles.googleBtnRow}>
            <View style={styles.googleIconSlot}>
              <GoogleIcon size={20} />
            </View>
            <AppText variant="bodySemiBold" color={theme.colors.text} style={styles.googleBtnLabel}>
              {label}
            </AppText>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.screenPadding,
  },

  // Ember glow
  glowAnchor: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
  },
  glowGradient: {
    width:  380,
    height: 380,
    top:    -60,
  },

  // Top section
  topSection: {
    flex:           1,
    alignItems:     "center",
    justifyContent: "center",
    gap:            16,
    paddingTop:     40,
  },
  logoWrap: {
    marginBottom: 8,
  },
  logoBox: {
    width:           76,
    height:          76,
    borderRadius:    26,
    backgroundColor: theme.colors.accentSoft,
    borderWidth:     1,
    borderColor:     "rgba(255,122,26,0.28)",
    alignItems:      "center",
    justifyContent:  "center",
    // Subtle glow
    shadowColor:     theme.colors.accent,
    shadowOffset:    { width: 0, height: 0 },
    shadowOpacity:   0.3,
    shadowRadius:    24,
    elevation:       8,
  },
  wordmark: {
    letterSpacing: 8,
    fontSize:      40,
  },
  tagline: {
    textAlign:  "center",
    lineHeight: 24,
  },

  // Bottom section
  bottomSection: {
    paddingBottom: 24,
    gap:           16,
  },
  errorBanner: {
    backgroundColor: "rgba(255,92,92,0.1)",
    borderRadius:    theme.radius.md,
    paddingVertical:   10,
    paddingHorizontal: 14,
    borderWidth:     1,
    borderColor:     "rgba(255,92,92,0.2)",
  },
  errorText: {
    textAlign: "center",
  },
  sleepBanner: {
    paddingVertical: 6,
  },
  sleepText: {
    textAlign: "center",
  },

  // Google button (custom — full-width dark card style)
  googleBtn: {
    borderRadius: theme.radius.lg,
    shadowColor:  "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation:    4,
  },
  googleBtnInner: {
    height:          58,
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius:    theme.radius.lg,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
    overflow:        "hidden",
  },
  googleBtnRow: {
    flexDirection: "row",
    alignItems:    "center",
    gap:           12,
  },
  googleIconSlot: {
    width:  20,
    height: 20,
    alignItems:     "center",
    justifyContent: "center",
  },
  googleBtnLabel: {
    fontSize: theme.fontSize.bodyLg,
  },

  // Legal
  legal: {
    textAlign: "center",
    lineHeight: 18,
    color:     theme.colors.textFaint,
    fontSize:  11,
  },
});

