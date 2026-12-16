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

  success:     "#3DDC97",
  successSoft: "rgba(61, 220, 151, 0.14)",
  successLine: "rgba(61, 220, 151, 0.35)",
  danger:      "#FF5C5C",
  missed:      "#D96B6B",
  missedSoft:  "rgba(217, 107, 107, 0.14)",
  missedLine:  "rgba(217, 107, 107, 0.35)",
  rest:        "#7C8CFF",
  grace:       "#FFB020",
  graceSoft:   "rgba(255, 176, 32, 0.14)",
  graceLine:   "rgba(255, 176, 32, 0.55)",

  // Badge tier colors (distinct from green, ember, and amber)
  badgeBronze:       "#CD7F32",
  badgeBronzeTint:   "#2A1A0B",
  badgeSilver:       "#C4CBD6",
  badgeSilverTint:   "#1E2228",
  badgeSapphire:     "#5B8DEF",
  badgeSapphireTint: "#101E38",
  badgeViolet:       "#A78BFA",
  badgeVioletTint:   "#211938",
  badgeLegend:       "#F472B6",
  badgeLegendTint:   "#321526",
} as const;

export const badgeTiers = {
  bronze: {
    color: "#CD7F32",
    tint:  "#2A1A0B",
    from:  "#E39D56",
    to:    "#8C5119",
    glow:  "rgba(205, 127, 50, 0.35)",
    label: "Bronze",
  },
  silver: {
    color: "#C4CBD6",
    tint:  "#1E2228",
    from:  "#E2E7EE",
    to:    "#8892A0",
    glow:  "rgba(196, 203, 214, 0.32)",
    label: "Silver",
  },
  sapphire: {
    color: "#5B8DEF",
    tint:  "#101E38",
    from:  "#82AAFF",
    to:    "#2F5EC4",
    glow:  "rgba(91, 141, 239, 0.38)",
    label: "Sapphire",
  },
  violet: {
    color: "#A78BFA",
    tint:  "#211938",
    from:  "#C4B5FD",
    to:    "#6D28D9",
    glow:  "rgba(167, 139, 250, 0.38)",
    label: "Violet",
  },
  legend: {
    color: "#F472B6",
    tint:  "#321526",
    from:  "#F9A8D4",
    to:    "#BE185D",
    glow:  "rgba(244, 114, 182, 0.40)",
    label: "Legend",
  },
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
  badgeTiers,
  fonts,
  fontSize,
  spacing,
  radius,
  screenPadding: SCREEN_PADDING,
} as const;

export type Theme = typeof theme;

