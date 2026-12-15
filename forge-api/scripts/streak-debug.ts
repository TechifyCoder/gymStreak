/**
 * Read-only dev script to inspect computeStreak() output for a user by email.
 *
 * Usage:
 *   npx tsx scripts/streak-debug.ts user@example.com
 *
 * Strictly READ-ONLY: executes SELECT queries only and never writes to the DB.
 */

import { and, asc, eq } from "drizzle-orm";
import { closeDb, db } from "../src/db/client";
import { checkins, habits, users } from "../src/db/schema";
import { todayInKolkata } from "../src/lib/date";
import { computeStreak } from "../src/lib/streak";

async function main(): Promise<void> {
  const email = process.argv[2]?.trim();
  if (!email) {
    console.error("Usage: npx tsx scripts/streak-debug.ts <user-email>");
    process.exitCode = 1;
    return;
  }

  try {
    const userRows = await db
      .select({ id: users.id, email: users.email, name: users.name, timezone: users.timezone })
      .from(users)
      .where(eq(users.email, email));

    const user = userRows[0];
    if (!user) {
      console.error(`No user found for email: ${email}`);
      process.exitCode = 1;
      return;
    }

    const habitRows = await db
      .select({ id: habits.id, slug: habits.slug, name: habits.name, offWeekdays: habits.offWeekdays })
      .from(habits)
      .where(and(eq(habits.userId, user.id), eq(habits.slug, "gym")));

    const habit = habitRows[0];
    if (!habit) {
      console.error(`No gym habit found for user: ${user.email}`);
      process.exitCode = 1;
      return;
    }

    const rows = await db
      .select({ checkinDate: checkins.checkinDate })
      .from(checkins)
      .where(
        and(
          eq(checkins.userId, user.id),
          eq(checkins.habitId, habit.id),
          eq(checkins.valid, true),
        ),
      )
      .orderBy(asc(checkins.checkinDate));

    const checkinDates = rows.map((r) => r.checkinDate);
    const today = todayInKolkata();
    const offWeekdays = habit.offWeekdays as number[];
    const result = computeStreak(checkinDates, today, offWeekdays);

    console.log(
      JSON.stringify(
        {
          user: { email: user.email, name: user.name, timezone: user.timezone },
          habit: { slug: habit.slug, name: habit.name, offWeekdays },
          today,
          checkinDates,
          streak: result,
        },
        null,
        2,
      ),
    );
  } finally {
    await closeDb();
  }
}

void main().catch((err: unknown) => {
  console.error("streak-debug failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
