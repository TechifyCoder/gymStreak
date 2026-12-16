/**
 * Single source of truth for Forge badge names, tiers, colors, and icons.
 * Pure TypeScript (imports only theme tokens). No React Native or network imports.
 */
import { theme } from "../theme";
import type { BadgeTier } from "../types/api";

export type BadgeHabit = "gym" | "study";

export const BADGE_MILESTONES = [
  3, 7, 14, 21, 30, 45, 60, 75, 90, 120, 180, 270, 365,
] as const;

export interface BadgeCatalogEntry {
  name: string;
  tier: BadgeTier;
  /** Verified MaterialCommunityIcons glyph name */
  icon: string;
}

export interface TierColorSpec {
  color: string;
  tint:  string;
  glow:  string;
  label: string;
}

export const TIER_COLORS: Record<BadgeTier, TierColorSpec> = {
  bronze: {
    color: theme.badgeTiers.bronze.color,
    tint:  theme.badgeTiers.bronze.tint,
    glow:  theme.badgeTiers.bronze.glow,
    label: theme.badgeTiers.bronze.label,
  },
  silver: {
    color: theme.badgeTiers.silver.color,
    tint:  theme.badgeTiers.silver.tint,
    glow:  theme.badgeTiers.silver.glow,
    label: theme.badgeTiers.silver.label,
  },
  sapphire: {
    color: theme.badgeTiers.sapphire.color,
    tint:  theme.badgeTiers.sapphire.tint,
    glow:  theme.badgeTiers.sapphire.glow,
    label: theme.badgeTiers.sapphire.label,
  },
  violet: {
    color: theme.badgeTiers.violet.color,
    tint:  theme.badgeTiers.violet.tint,
    glow:  theme.badgeTiers.violet.glow,
    label: theme.badgeTiers.violet.label,
  },
  legend: {
    color: theme.badgeTiers.legend.color,
    tint:  theme.badgeTiers.legend.tint,
    glow:  theme.badgeTiers.legend.glow,
    label: theme.badgeTiers.legend.label,
  },
};

export const BADGE_CATALOG: Record<BadgeHabit, Record<number, BadgeCatalogEntry>> = {
  gym: {
    3:   { name: "Iron Rookie",    tier: "bronze",   icon: "shield-outline" },
    7:   { name: "Week Warrior",   tier: "bronze",   icon: "flash" },
    14:  { name: "Steel Habit",    tier: "silver",   icon: "hammer" },
    21:  { name: "Habit Forged",   tier: "silver",   icon: "fire" },
    30:  { name: "Month Machine",  tier: "sapphire", icon: "calendar-star" },
    45:  { name: "Unbroken",       tier: "sapphire", icon: "link-variant" },
    60:  { name: "Iron Will",      tier: "violet",   icon: "anvil" },
    75:  { name: "Relentless",     tier: "violet",   icon: "sword-cross" },
    90:  { name: "Quarter Titan",  tier: "violet",   icon: "trophy-outline" },
    120: { name: "Forge Master",   tier: "legend",   icon: "medal" },
    180: { name: "Half-Year Hero", tier: "legend",   icon: "crown" },
    270: { name: "Unstoppable",    tier: "legend",   icon: "star-four-points" },
    365: { name: "Forge Legend",   tier: "legend",   icon: "diamond-stone" },
  },
  study: {
    3:   { name: "Focus Starter",     tier: "bronze",   icon: "notebook-outline" },
    7:   { name: "Deep Week",         tier: "bronze",   icon: "lightbulb-on-outline" },
    14:  { name: "Mind Builder",      tier: "silver",   icon: "book-open-outline" },
    21:  { name: "Habit Scholar",     tier: "silver",   icon: "clock-check-outline" },
    30:  { name: "Month of Focus",    tier: "sapphire", icon: "calendar-check" },
    45:  { name: "Steady Mind",       tier: "sapphire", icon: "compass-outline" },
    60:  { name: "Iron Focus",        tier: "violet",   icon: "brain" },
    75:  { name: "Relentless Reader", tier: "violet",   icon: "book-clock-outline" },
    90:  { name: "Quarter Scholar",   tier: "violet",   icon: "school-outline" },
    120: { name: "Mind Forge",        tier: "legend",   icon: "lighthouse" },
    180: { name: "Half-Year Sage",    tier: "legend",   icon: "owl" },
    270: { name: "Unshakeable",       tier: "legend",   icon: "chess-king" },
    365: { name: "Forge Scholar",     tier: "legend",   icon: "crystal-ball" },
  },
};

export function getBadgeInfo(habit: BadgeHabit, milestone: number): BadgeCatalogEntry {
  const entry = BADGE_CATALOG[habit]?.[milestone];
  if (entry) return entry;
  return {
    name: `${milestone}-day badge`,
    tier: "silver",
    icon: "medal",
  };
}
