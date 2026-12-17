CREATE TYPE "public"."assessment_kind" AS ENUM('survey', 'feedback_360');--> statement-breakpoint
CREATE TYPE "public"."rater_suggestion_status" AS ENUM('pending', 'approved', 'declined');--> statement-breakpoint
CREATE TABLE "rater_suggestion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"email" text NOT NULL,
	"group_tag" text NOT NULL,
	"status" "rater_suggestion_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rater_suggestion_email" UNIQUE("assessment_id","email")
);
--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "kind" "assessment_kind" DEFAULT 'survey' NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "subject_person_id" uuid;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "subject_link_hash" text;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "subject_link_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rater_suggestion" ADD CONSTRAINT "rater_suggestion_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_subject_person_id_person_id_fk" FOREIGN KEY ("subject_person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_subject_link_hash_unique" UNIQUE("subject_link_hash");