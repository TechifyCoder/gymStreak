import { pgTable, uuid, text, timestamp, integer, doublePrecision, real, boolean, date, unique, index } from "drizzle-orm/pg-core";

// Convenience alias: timestamptz = timestamp with time zone
const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
import { sql, relations } from "drizzle-orm";

// ─── users ───────────────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id:        uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  googleSub: text("google_sub").unique().notNull(),
  email:     text("email").notNull(),
  name:      text("name"),
  avatarUrl: text("avatar_url"),
  timezone:  text("timezone").notNull().default("Asia/Kolkata"),
  createdAt: timestamptz("created_at").notNull().default(sql`now()`),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

// ─── habits ──────────────────────────────────────────────────────────────────
// off_weekdays: JS weekday numbers (0=Sun, 1=Mon … 6=Sat).
// Default {0} means Sunday is always a rest day.

export const habits = pgTable(
  "habits",
  {
    id:          uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId:      uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    slug:        text("slug").notNull(),
    name:        text("name").notNull(),
    offWeekdays: integer("off_weekdays").array().notNull().default(sql`'{0}'`),
    locationLat: doublePrecision("location_lat"),
    locationLng: doublePrecision("location_lng"),
    radiusM:     integer("radius_m").notNull().default(150),
    createdAt:   timestamptz("created_at").notNull().default(sql`now()`),
  },
  (table) => [
    unique("habits_user_slug_unique").on(table.userId, table.slug),
  ],
);

export type Habit = typeof habits.$inferSelect;
export type NewHabit = typeof habits.$inferInsert;

// ─── checkins ────────────────────────────────────────────────────────────────
// checkin_date is the Asia/Kolkata calendar date (YYYY-MM-DD string from the server).

export const checkins = pgTable(
  "checkins",
  {
    id:          uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId:      uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    habitId:     uuid("habit_id").notNull().references(() => habits.id, { onDelete: "cascade" }),
    checkinDate: date("checkin_date").notNull(),
    checkedAt:   timestamptz("checked_at").notNull().default(sql`now()`),
    lat:         doublePrecision("lat"),
    lng:         doublePrecision("lng"),
    accuracyM:   real("accuracy_m"),
    distanceM:   real("distance_m"),
    valid:       boolean("valid").notNull().default(true),
    createdAt:   timestamptz("created_at").notNull().default(sql`now()`),
  },
  (table) => [
    unique("checkins_user_habit_date_unique").on(table.userId, table.habitId, table.checkinDate),
    index("checkins_user_habit_date_idx").on(table.userId, table.habitId, table.checkinDate),
  ],
);

export type Checkin = typeof checkins.$inferSelect;
export type NewCheckin = typeof checkins.$inferInsert;

// ─── badges ──────────────────────────────────────────────────────────────────
// Earned streak milestone badges. Never deleted when a streak resets.
// earned_date is the earliest Asia/Kolkata date on which a streak reached milestone.

export const badges = pgTable(
  "badges",
  {
    id:         uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId:     uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    habitId:    uuid("habit_id").notNull().references(() => habits.id, { onDelete: "cascade" }),
    milestone:  integer("milestone").notNull(),
    earnedDate: date("earned_date").notNull(),
    createdAt:  timestamptz("created_at").notNull().default(sql`now()`),
  },
  (table) => [
    unique("badges_user_habit_milestone_unique").on(table.userId, table.habitId, table.milestone),
  ],
);

export type Badge = typeof badges.$inferSelect;
export type NewBadge = typeof badges.$inferInsert;

// ─── relations (optional — used by Drizzle relational API) ───────────────────

export const usersRelations = relations(users, ({ many }) => ({
  habits:   many(habits),
  checkins: many(checkins),
  badges:   many(badges),
}));

export const habitsRelations = relations(habits, ({ one, many }) => ({
  user:     one(users, { fields: [habits.userId], references: [users.id] }),
  checkins: many(checkins),
  badges:   many(badges),
}));

export const checkinsRelations = relations(checkins, ({ one }) => ({
  user:  one(users,  { fields: [checkins.userId],  references: [users.id] }),
  habit: one(habits, { fields: [checkins.habitId], references: [habits.id] }),
}));

export const badgesRelations = relations(badges, ({ one }) => ({
  user:  one(users,  { fields: [badges.userId],  references: [users.id] }),
  habit: one(habits, { fields: [badges.habitId], references: [habits.id] }),
}));
