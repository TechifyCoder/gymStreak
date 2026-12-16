import { pgTable, uuid, text, timestamp, integer, doublePrecision, real, boolean, date, jsonb, unique, index, primaryKey } from "drizzle-orm/pg-core";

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
// Midnight rule: a workout belongs to the IST date of its start; completing a
// started workout from yesterday is allowed until 03:00 IST.

export type CheckinStatus = "started" | "completed";

export interface CheckinFlags {
  rejectedMock?:        number;
  rejectedLowAccuracy?: number;
  [key: string]: number | boolean | string | undefined;
}

export const checkins = pgTable(
  "checkins",
  {
    id:             uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId:         uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    habitId:        uuid("habit_id").notNull().references(() => habits.id, { onDelete: "cascade" }),
    checkinDate:    date("checkin_date").notNull(),
    checkedAt:      timestamptz("checked_at").notNull().default(sql`now()`),
    lat:            doublePrecision("lat"),
    lng:            doublePrecision("lng"),
    accuracyM:      real("accuracy_m"),
    distanceM:      real("distance_m"),
    valid:          boolean("valid").notNull().default(true),
    status:         text("status").$type<CheckinStatus>().notNull().default("completed"),
    startedAt:      timestamptz("started_at"),
    completedAt:    timestamptz("completed_at"),
    startDistanceM: real("start_distance_m"),
    endDistanceM:   real("end_distance_m"),
    startAccuracyM: real("start_accuracy_m"),
    endAccuracyM:   real("end_accuracy_m"),
    flags:          jsonb("flags").$type<CheckinFlags>().notNull().default(sql`'{}'::jsonb`),
    createdAt:      timestamptz("created_at").notNull().default(sql`now()`),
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

// ─── study_sessions ──────────────────────────────────────────────────────────
// Client-generated UUID id guarantees idempotent uploads across retries.
// day_ist is the Asia/Kolkata date of started_at (midnight sessions belong to start date).

export interface StudySessionFlags {
  lowFrames?:  boolean;
  clockDrift?: boolean;
  [key: string]: boolean | number | string | undefined;
}

export const studySessions = pgTable(
  "study_sessions",
  {
    id:              uuid("id").primaryKey(),
    userId:          uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    startedAt:       timestamptz("started_at").notNull(),
    endedAt:         timestamptz("ended_at").notNull(),
    dayIst:          date("day_ist").notNull(),
    verifiedSeconds: integer("verified_seconds").notNull(),
    frameCount:      integer("frame_count").notNull(),
    intervalSeconds: integer("interval_seconds").notNull(),
    plannedSeconds:  integer("planned_seconds"),
    flags:           jsonb("flags").$type<StudySessionFlags>().notNull().default(sql`'{}'::jsonb`),
    createdAt:       timestamptz("created_at").notNull().default(sql`now()`),
  },
  (table) => [
    index("study_sessions_user_day_idx").on(table.userId, table.dayIst),
  ],
);

export type StudySession = typeof studySessions.$inferSelect;
export type NewStudySession = typeof studySessions.$inferInsert;

// ─── study_goal_changes ──────────────────────────────────────────────────────
// Per-user daily Study goal history. Each change takes effect on effective_from (IST).

export const studyGoalChanges = pgTable(
  "study_goal_changes",
  {
    userId:        uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    effectiveFrom: date("effective_from").notNull(),
    minutes:       integer("minutes").notNull(),
    createdAt:     timestamptz("created_at").notNull().default(sql`now()`),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.effectiveFrom] }),
  ],
);

export type StudyGoalChangeRow = typeof studyGoalChanges.$inferSelect;
export type NewStudyGoalChangeRow = typeof studyGoalChanges.$inferInsert;

// ─── relations (optional — used by Drizzle relational API) ───────────────────

export const usersRelations = relations(users, ({ many }) => ({
  habits:           many(habits),
  checkins:         many(checkins),
  badges:           many(badges),
  studySessions:    many(studySessions),
  studyGoalChanges: many(studyGoalChanges),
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

export const studySessionsRelations = relations(studySessions, ({ one }) => ({
  user: one(users, { fields: [studySessions.userId], references: [users.id] }),
}));

export const studyGoalChangesRelations = relations(studyGoalChanges, ({ one }) => ({
  user: one(users, { fields: [studyGoalChanges.userId], references: [users.id] }),
}));
