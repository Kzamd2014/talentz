-- 0-10 recommend scores and single-choice questions (Dec 2026).
-- Safe to run more than once.
ALTER TYPE "public"."item_type" ADD VALUE IF NOT EXISTS 'recommend';
--> statement-breakpoint
ALTER TYPE "public"."item_type" ADD VALUE IF NOT EXISTS 'choice';
--> statement-breakpoint
ALTER TABLE "answer" ADD COLUMN IF NOT EXISTS "choice" integer;
--> statement-breakpoint
ALTER TABLE "draft_answer" ADD COLUMN IF NOT EXISTS "choice" integer;
--> statement-breakpoint
ALTER TABLE "item" ADD COLUMN IF NOT EXISTS "options" jsonb;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "answer" ADD CONSTRAINT "answer_choice_range" CHECK ("answer"."choice" IS NULL OR ("answer"."choice" >= 0 AND "answer"."choice" <= 10));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "draft_answer" ADD CONSTRAINT "draft_answer_choice_range" CHECK ("draft_answer"."choice" IS NULL OR ("draft_answer"."choice" >= 0 AND "draft_answer"."choice" <= 10));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
