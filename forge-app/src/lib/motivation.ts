/**
 * Motivation lines — one per day, deterministic by date hash.
 * No cringe, no toxic positivity. Short and punchy.
 */

const LINES = [
  "One more day. One more rep.",
  "Consistency beats intensity.",
  "You showed up. That's the hardest part.",
  "Discipline is the bridge between goals and results.",
  "The only bad workout is the one that didn't happen.",
  "Forge yourself, one day at a time.",
  "Stack the days. Build the habit.",
  "Small steps, big changes.",
  "You're building something most people quit.",
  "Progress, not perfection.",
  "Show up. Shut up. Train.",
  "Your future self will thank you.",
  "Every check-in is a promise kept.",
  "Grind now, shine later.",
  "Today is a link in the chain.",
  "Iron sharpens iron.",
  "Earn your rest day.",
  "You didn't come this far to only come this far.",
  "The flame grows with every visit.",
  "Momentum is everything.",
  "Yesterday's effort is today's strength.",
  "Keep the streak alive.",
  "No shortcuts, no excuses.",
  "Make it a habit, not a chore.",
  "The gym doesn't care about your mood. Go anyway.",
  "Your body keeps score.",
  "Brick by brick.",
  "This is what discipline looks like.",
  "Another day, another proof.",
  "Respect the process.",
  "You're stronger than your excuses.",
  "The fire only dies when you stop feeding it.",
] as const;

const NOT_CHECKED_IN = [
  "Your gym is waiting.",
  "Time to earn today's check mark.",
  "Haven't checked in yet — let's go.",
  "The day isn't done. Hit the gym.",
] as const;

const CHECKED_IN_LINES = [
  "Done for today. Well earned.",
  "Today's box is checked. Rest up.",
  "Solid. See you tomorrow.",
  "Fire's been fed. Good work.",
] as const;

const REST_DAY_LINES = [
  "Rest day. Recovery is part of the plan.",
  "Muscles grow on rest days. Enjoy it.",
  "Recharge. Tomorrow we go again.",
  "Today's work: recover.",
] as const;

const STREAK_BROKEN = [
  "Fresh start. The best streak is ahead.",
  "Day 0. This is where it begins.",
  "Reset isn't failure — quitting is.",
] as const;

const MILESTONE_CLOSE = [
  "Almost there — keep pushing.",
  "The milestone is in sight.",
  "So close. Don't stop now.",
] as const;

/** Deterministic hash to pick a line stable for a given YYYY-MM-DD. */
function hashDate(date: string): number {
  let h = 0;
  for (let i = 0; i < date.length; i++) {
    h = (h * 31 + date.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function pick<T>(arr: readonly T[], date: string): T {
  return arr[hashDate(date) % arr.length]!;
}

export interface MotivationState {
  checkedInToday: boolean;
  todayIsRestDay: boolean;
  currentStreak:  number;
  daysToMilestone: number | null;
}

export function getMotivationLine(date: string, state: MotivationState): string {
  if (state.todayIsRestDay) return pick(REST_DAY_LINES, date);
  if (state.checkedInToday) return pick(CHECKED_IN_LINES, date);
  if (state.currentStreak === 0 && !state.checkedInToday) return pick(STREAK_BROKEN, date);
  if (state.daysToMilestone != null && state.daysToMilestone <= 2) return pick(MILESTONE_CLOSE, date);
  if (!state.checkedInToday) return pick(NOT_CHECKED_IN, date);
  return pick(LINES, date);
}
