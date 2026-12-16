/**
 * Pure daily quote picker.
 * No React, Expo, or network imports. Safely skips malformed entries.
 */

export type QuoteHabit = "gym" | "study";

export interface DailyQuote {
  text:   string;
  author?: string;
  habit?: "gym" | "study" | "all";
}

const EPOCH_MS_2024_01_01 = Date.UTC(2024, 0, 1);
const MS_PER_DAY = 86_400_000;

function daysSince2024(dateIST: string): number {
  const parts = dateIST.split("-").map(Number);
  const y = parts[0] ?? 2024;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return 0;
  }
  const target = Date.UTC(y, m - 1, d);
  return Math.floor((target - EPOCH_MS_2024_01_01) / MS_PER_DAY);
}

/**
 * Filters valid quote entries matching `habit`, `"all"`, or missing `habit`.
 * Returns null if no valid quote matches (never throws on malformed input).
 */
export function pickDailyQuote(
  rawQuotes: unknown,
  habit: QuoteHabit,
  dateIST: string,
): DailyQuote | null {
  if (!Array.isArray(rawQuotes)) return null;

  const filtered: DailyQuote[] = [];
  for (const item of rawQuotes) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const text = obj["text"];
    if (typeof text !== "string" || text.trim().length === 0) continue;

    const rawHabit = obj["habit"];
    const matches =
      rawHabit === undefined ||
      rawHabit === null ||
      rawHabit === "all" ||
      rawHabit === habit;
    if (!matches) continue;

    const author =
      typeof obj["author"] === "string" && obj["author"].trim().length > 0
        ? obj["author"].trim()
        : undefined;

    filtered.push({
      text: text.trim(),
      ...(author ? { author } : {}),
      ...(rawHabit === "gym" || rawHabit === "study" || rawHabit === "all"
        ? { habit: rawHabit }
        : {}),
    });
  }

  if (filtered.length === 0) return null;

  const dayIndex = daysSince2024(dateIST);
  const safeIdx = ((dayIndex % filtered.length) + filtered.length) % filtered.length;
  return filtered[safeIdx] ?? null;
}
