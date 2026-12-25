-- Safe to run twice.
CREATE TABLE IF NOT EXISTS "change_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"change_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"answers" jsonb NOT NULL,
	"checked_on" date NOT NULL,
	"previous" jsonb,
	CONSTRAINT "change_check_change_kind" UNIQUE("change_id","kind")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "change_check" ADD CONSTRAINT "change_check_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "change_check" ADD CONSTRAINT "change_check_change_id_change_id_fk" FOREIGN KEY ("change_id") REFERENCES "public"."change"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
