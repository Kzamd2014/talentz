CREATE TYPE "public"."channel_kind" AS ENUM('slack', 'teams');--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'channel_settings_changed';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'channel_post_failed';--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "channel_reminders" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "channel_closing_soon_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "channel_closed_notice_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "channel_kind" "channel_kind";--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "channel_webhook_encrypted" text;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "practitioner_webhook_encrypted" text;