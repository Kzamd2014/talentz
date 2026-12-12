CREATE TYPE "public"."activity_action" AS ENUM('assessment_created', 'assessment_opened', 'invitations_sent', 'reminders_sent', 'assessment_closed', 'assessment_reopened', 'assessment_rerun', 'assessment_deleted', 'colleague_invited', 'colleague_invite_withdrawn', 'colleague_joined', 'colleague_removed', 'colleague_made_owner', 'ai_settings_changed');--> statement-breakpoint
CREATE TABLE "activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" text,
	"actor_email" text NOT NULL,
	"action" "activity_action" NOT NULL,
	"subject" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_org_created" ON "activity" USING btree ("organization_id","created_at");