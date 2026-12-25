-- Safe to run twice: a preview deploy may have run it before.
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "opens_on" date;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "repeat_from" date;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "opened_on" date;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "repeat_months" integer;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "open_days" integer;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "repeat_people" boolean;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "schedule_notice_for" date;