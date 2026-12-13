ALTER TYPE "public"."activity_action" ADD VALUE 'person_removed';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'retention_cleanup';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'retention_changed';--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "invites_deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "comments_deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "retention_invite_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "retention_comment_months" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "retention_plan_months" integer DEFAULT 12 NOT NULL;