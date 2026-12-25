-- Safe to run twice: a preview deploy may have run an earlier version of this on the same database.
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'company_sign_in_required';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'company_sign_in_optional';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'signed_in';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'activity_exported';--> statement-breakpoint
ALTER TABLE "company_connection" ADD COLUMN IF NOT EXISTS "required" boolean DEFAULT false NOT NULL;