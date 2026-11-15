/** Returns the first word of a full name, or fallback if name is null/empty. */
export function firstName(name: string | null | undefined, fallback = "there"): string {
  if (!name) return fallback;
  return name.trim().split(/\s+/)[0] ?? fallback;
}

/** Returns time-based greeting: Morning / Afternoon / Evening */
export function timeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  return "Evening";
}

/** Clamps a value between min and max. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

