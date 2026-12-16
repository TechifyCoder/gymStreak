/**
 * Image-based time-lapse frame player (NO video or media libraries).
 *
 * - Default 8 fps at 1x, 16 fps at 2x, 32 fps at 4x.
 * - Tap frame to pause/resume.
 * - Simple View-based scrub slider (tap or drag).
 * - Preloads the next 5 frames off-screen to avoid flicker.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, PanResponder, Pressable, StyleSheet, View } from "react-native";
import { Film, Pause, Play } from "lucide-react-native";

import { AppText } from "../components/AppText";
import { theme } from "../theme";
import { getSessionFrameFiles } from "./recorder";

interface StudyTimelapsePlayerProps {
  sessionId:   string;
  refreshKey?: number;
  onLoaded?:   (frameCount: number) => void;
}

const BASE_FPS = 8;
const SPEEDS = [1, 2, 4] as const;

export function StudyTimelapsePlayer({
  sessionId,
  refreshKey = 0,
  onLoaded,
}: StudyTimelapsePlayerProps) {
  const [frames, setFrames] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [trackWidth, setTrackWidth] = useState(1);

  const framesLenRef = useRef(0);
  const trackWidthRef = useRef(1);
  framesLenRef.current = frames?.length ?? 0;
  trackWidthRef.current = trackWidth;

  useEffect(() => {
    let cancelled = false;
    void getSessionFrameFiles(sessionId).then((list) => {
      if (cancelled) return;
      setFrames(list);
      setIndex(0);
      setPlaying(list.length > 1);
      onLoaded?.(list.length);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, refreshKey, onLoaded]);

  useEffect(() => {
    if (!playing || !frames || frames.length <= 1) return;
    const intervalMs = Math.max(30, Math.round(1_000 / (BASE_FPS * speed)));
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % frames.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [playing, frames, speed]);

  const scrubToX = (x: number) => {
    const len = framesLenRef.current;
    if (len <= 1) return;
    const clamped = Math.max(0, Math.min(x, trackWidthRef.current));
    const ratio = clamped / Math.max(1, trackWidthRef.current);
    setIndex(Math.min(len - 1, Math.round(ratio * (len - 1))));
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder:  () => true,
        onPanResponderGrant: (evt) => {
          setPlaying(false);
          scrubToX(evt.nativeEvent.locationX);
        },
        onPanResponderMove: (evt) => {
          scrubToX(evt.nativeEvent.locationX);
        },
      }),
    [],
  );

  if (frames === null) {
    return (
      <View style={styles.emptyBox}>
        <AppText variant="caption" color={theme.colors.textMuted}>
          Loading frames…
        </AppText>
      </View>
    );
  }

  if (frames.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Film size={24} color={theme.colors.textFaint} strokeWidth={1.75} />
        <AppText variant="body" color={theme.colors.textMuted} style={styles.emptyText}>
          Frames were deleted to save space
        </AppText>
      </View>
    );
  }

  const currentUri = frames[index] ?? frames[0]!;
  const progress = frames.length > 1 ? index / (frames.length - 1) : 1;

  // Preload next 5 frames off-screen to avoid flicker
  const preloadUris: string[] = [];
  for (let offset = 1; offset <= 5; offset++) {
    const target = frames[(index + offset) % frames.length];
    if (target && target !== currentUri && !preloadUris.includes(target)) {
      preloadUris.push(target);
    }
  }

  return (
    <View style={styles.root}>
      {/* Frame display — tap anywhere to pause/resume */}
      <Pressable
        style={styles.frameBox}
        onPress={() => setPlaying((p) => !p)}
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pause time-lapse" : "Play time-lapse"}
      >
        <Image
          source={{ uri: currentUri }}
          style={styles.frameImage}
          resizeMode="cover"
          fadeDuration={0}
        />
        <View style={styles.playBadge}>
          {playing ? (
            <Pause size={16} color={theme.colors.text} strokeWidth={1.75} />
          ) : (
            <Play size={16} color={theme.colors.text} strokeWidth={1.75} />
          )}
        </View>
        {preloadUris.map((uri) => (
          <Image
            key={uri}
            source={{ uri }}
            style={styles.preload}
            fadeDuration={0}
          />
        ))}
      </Pressable>

      {/* Simple View-based scrub slider */}
      <View
        style={styles.sliderWrap}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width || 1)}
        {...panResponder.panHandlers}
      >
        <View style={styles.sliderTrack}>
          <View style={[styles.sliderFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>

      {/* Controls row: frame counter + speed chips */}
      <View style={styles.controlsRow}>
        <AppText variant="caption" color={theme.colors.textMuted} style={styles.frameCounter}>
          {index + 1} / {frames.length}
        </AppText>
        <View style={styles.speedRow}>
          {SPEEDS.map((s) => {
            const active = speed === s;
            return (
              <Pressable
                key={s}
                style={[styles.speedChip, active && styles.speedChipActive]}
                onPress={() => setSpeed(s)}
              >
                <AppText
                  variant="captionMedium"
                  color={active ? theme.colors.accent : theme.colors.textMuted}
                >
                  {s}x
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 10,
  },
  frameBox: {
    width:           "100%",
    aspectRatio:     3 / 4,
    maxHeight:       320,
    borderRadius:    theme.radius.xl,
    overflow:        "hidden",
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
  },
  frameImage: {
    width:  "100%",
    height: "100%",
  },
  playBadge: {
    position:        "absolute",
    bottom:          12,
    right:           12,
    width:           34,
    height:          34,
    borderRadius:    17,
    backgroundColor: "rgba(10, 10, 11, 0.72)",
    alignItems:      "center",
    justifyContent:  "center",
  },
  preload: {
    position: "absolute",
    width:    1,
    height:   1,
    opacity:  0,
  },
  sliderWrap: {
    height:         28,
    justifyContent: "center",
  },
  sliderTrack: {
    width:           "100%",
    height:          6,
    borderRadius:    3,
    backgroundColor: theme.colors.surfaceRaised,
    overflow:        "hidden",
  },
  sliderFill: {
    height:          "100%",
    borderRadius:    3,
    backgroundColor: theme.colors.accent,
  },
  controlsRow: {
    flexDirection:  "row",
    alignItems:     "center",
    justifyContent: "space-between",
  },
  frameCounter: {
    fontVariant: ["tabular-nums"],
  },
  speedRow: {
    flexDirection: "row",
    gap:           8,
  },
  speedChip: {
    paddingHorizontal: 12,
    paddingVertical:   6,
    borderRadius:      theme.radius.full,
    backgroundColor:   theme.colors.surfaceRaised,
    borderWidth:       1,
    borderColor:       theme.colors.border,
  },
  speedChipActive: {
    borderColor:     theme.colors.accent,
    backgroundColor: theme.colors.accentSoft,
  },
  emptyBox: {
    width:           "100%",
    height:          150,
    borderRadius:    theme.radius.xl,
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth:     1,
    borderColor:     theme.colors.border,
    alignItems:      "center",
    justifyContent:  "center",
    gap:             8,
    padding:         20,
  },
  emptyText: {
    textAlign: "center",
  },
});
