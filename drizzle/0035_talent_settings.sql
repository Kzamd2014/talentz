ALTER TYPE "public"."activity_action" ADD VALUE 'talent_settings_changed';--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "managers_can_propose" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "share_placement_with_person" boolean DEFAULT false NOT NULL;