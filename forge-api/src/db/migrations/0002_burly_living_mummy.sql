ALTER TABLE "checkins" ADD COLUMN "status" text DEFAULT 'completed' NOT NULL;--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN "start_distance_m" real;--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN "end_distance_m" real;--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN "start_accuracy_m" real;--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN "end_accuracy_m" real;--> statement-breakpoint
ALTER TABLE "checkins" ADD COLUMN "flags" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "checkins"
SET
  "status" = 'completed',
  "started_at" = COALESCE("started_at", "created_at"),
  "completed_at" = COALESCE("completed_at", "created_at")
WHERE "started_at" IS NULL OR "completed_at" IS NULL;