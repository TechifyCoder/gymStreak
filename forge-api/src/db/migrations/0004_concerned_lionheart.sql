CREATE TABLE IF NOT EXISTS "study_goal_changes" (
	"user_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"minutes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_goal_changes_user_id_effective_from_pk" PRIMARY KEY("user_id","effective_from")
);
--> statement-breakpoint
ALTER TABLE "study_sessions" ADD COLUMN "planned_seconds" integer;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "study_goal_changes" ADD CONSTRAINT "study_goal_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
INSERT INTO "study_goal_changes" ("user_id", "effective_from", "minutes")
SELECT DISTINCT "user_id", '2000-01-01'::date, 30
FROM "study_sessions"
ON CONFLICT ("user_id", "effective_from") DO NOTHING;
