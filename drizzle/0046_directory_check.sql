ALTER TABLE "directory_connection" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "directory_connection" ADD COLUMN "problem" text;--> statement-breakpoint
ALTER TABLE "directory_connection" ADD COLUMN "waiting" jsonb;--> statement-breakpoint
ALTER TABLE "directory_connection" ADD COLUMN "left_as_is" text;