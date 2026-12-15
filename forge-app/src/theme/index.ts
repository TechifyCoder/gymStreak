// ─── Color tokens ─────────────────────────────────────────────────────────────

export const colors = {
  background:    "#0A0A0B",
  surface:       "#121214",
  surfaceRaised: "#1A1A1D",
  border:        "rgba(255, 255, 255, 0.07)",

  text:      "#F5F3EF",
  textMuted: "#8A8A93",
  textFaint: "#55555C",

  accent:     "#FF7A1A",
  accentSoft: "rgba(255, 122, 26, 0.14)",
  accentGlow: "rgba(255, 122, 26, 0.35)",

  success: "#3DDC97",
  danger:  "#FF5C5C",
  rest:    "#7C8CFF",
  grace:   "#FFB020",
} as const;

// ─── Font families (must match useFonts key names exactly) ───────────────────

export const fonts = {
  heading:        "Sora_700Bold",
  headingSemi:    "Sora_600SemiBold",
  soraBold:       "Sora_700Bold",       // alias for milestone / big numbers
  soraExtraBold:  "Sora_700Bold",       // alias — use heading weight
  body:           "Inter_400Regular",
  bodyMedium:     "Inter_500Medium",
  bodySemiBold:   "Inter_600SemiBold",
  interMedium:    "Inter_500Medium",    // alias for readability
} as const;

// ─── Font sizes ───────────────────────────────────────────────────────────────

export const fontSize = {
  caption:   12,
  captionLg: 13,
  body:      15,
  bodyLg:    16,
  title:     18,
  titleLg:   20,
  display:   32,
  hero:      88,
} as const;

// ─── Spacing (4pt scale) ──────────────────────────────────────────────────────

export const spacing = {
  xs:   4,
  sm:   8,
  md:   12,
  lg:   16,
  xl:   20,
  xxl:  24,
  xxxl: 32,
} as const;

// ─── Border radii ─────────────────────────────────────────────────────────────

export const radius = {
  sm:   8,
  md:   12,
  lg:   18,  // buttons
  xl:   24,  // cards
  full: 9999,
} as const;

// ─── Layout ───────────────────────────────────────────────────────────────────

export const SCREEN_PADDING = 20;

// ─── Convenience re-export ────────────────────────────────────────────────────

export const theme = {
  colors,
  fonts,
  fontSize,
  spacing,
  radius,
  screenPadding: SCREEN_PADDING,
} as const;

export type Theme = typeof theme;

