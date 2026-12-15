/**
 * Tracks which earned milestone badges the user has already celebrated on this device.
 * Stored under AsyncStorage key: `seenBadges:<userId>`.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

function seenKey(userId: string): string {
  return `seenBadges:${userId}`;
}

/**
 * Returns the saved list of seen milestones, or `null` if this key has never
 * been initialized (first run after updating to v1.2).
 */
export async function getSeenBadges(userId: string): Promise<number[] | null> {
  try {
    const raw = await AsyncStorage.getItem(seenKey(userId));
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  } catch (err) {
    console.warn("[badges] failed to read seenBadges:", String(err));
    return null;
  }
}

/** Merges `milestones` into `seenBadges:<userId>` uniquely. */
export async function markBadgesSeen(userId: string, milestones: number[]): Promise<void> {
  if (milestones.length === 0) return;
  try {
    const current = (await getSeenBadges(userId)) ?? [];
    const merged = Array.from(new Set([...current, ...milestones])).sort((a, b) => a - b);
    await AsyncStorage.setItem(seenKey(userId), JSON.stringify(merged));
  } catch (err) {
    console.warn("[badges] failed to save seenBadges:", String(err));
  }
}

/**
 * On first run (key does not exist), silently records all currently earned
 * badges as seen so the user does not get flooded with celebrations.
 *
 * On subsequent runs, returns any earned milestones missing from the seen list
 * (sorted ascending).
 */
export async function initOrFindUnseenBadges(
  userId: string,
  earnedMilestones: number[],
): Promise<number[]> {
  const existing = await getSeenBadges(userId);
  if (existing === null) {
    try {
      const unique = Array.from(new Set(earnedMilestones)).sort((a, b) => a - b);
      await AsyncStorage.setItem(seenKey(userId), JSON.stringify(unique));
    } catch (err) {
      console.warn("[badges] failed to initialize seenBadges:", String(err));
    }
    return [];
  }

  const seenSet = new Set(existing);
  return earnedMilestones
    .filter((m) => !seenSet.has(m))
    .sort((a, b) => a - b);
}
