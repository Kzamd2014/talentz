CREATE TABLE IF NOT EXISTS "training_program" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"goal" text,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"follow_up_days" integer DEFAULT 60 NOT NULL,
	"before_id" uuid,
	"after_id" uuid,
	"later_id" uuid,
	"managers_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_program_dates" CHECK ("training_program"."ends_on" >= "training_program"."starts_on"),
	CONSTRAINT "training_program_follow_up" CHECK ("training_program"."follow_up_days" BETWEEN 7 AND 365)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "training_program" ADD CONSTRAINT "training_program_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "training_program" ADD CONSTRAINT "training_program_before_id_assessment_id_fk" FOREIGN KEY ("before_id") REFERENCES "public"."assessment"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "training_program" ADD CONSTRAINT "training_program_after_id_assessment_id_fk" FOREIGN KEY ("after_id") REFERENCES "public"."assessment"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "training_program" ADD CONSTRAINT "training_program_later_id_assessment_id_fk" FOREIGN KEY ("later_id") REFERENCES "public"."assessment"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "training_program" ADD CONSTRAINT "training_program_managers_id_assessment_id_fk" FOREIGN KEY ("managers_id") REFERENCES "public"."assessment"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_program_org" ON "training_program" USING btree ("org_id");