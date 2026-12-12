ALTER TABLE "assessment" ADD COLUMN "results_frozen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "frozen_results" jsonb;