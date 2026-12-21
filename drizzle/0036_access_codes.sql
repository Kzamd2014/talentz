CREATE TYPE "public"."invite_kind" AS ENUM('email', 'code');--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'access_codes_added';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'access_codes_withdrawn';--> statement-breakpoint
ALTER TABLE "invite" ADD COLUMN "kind" "invite_kind" DEFAULT 'email' NOT NULL;