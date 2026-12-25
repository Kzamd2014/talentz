-- Survey questions in other languages (Dec 2026).
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS "survey_translation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"language" text NOT NULL,
	"content" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "survey_translation_language" UNIQUE("assessment_id","language")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "survey_translation" ADD CONSTRAINT "survey_translation_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
