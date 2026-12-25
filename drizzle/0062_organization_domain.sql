-- Safe to run twice: a preview deploy may have run an earlier version of this on the same database.
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'domain_added';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'domain_verified';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'domain_removed';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'domain_lapsed';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "organization_domain" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"domain" text NOT NULL,
	"proof" text NOT NULL,
	"verified_at" timestamp with time zone,
	"checked_at" timestamp with time zone,
	"missing_since" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_domain_org_domain" UNIQUE("org_id","domain")
);
--> statement-breakpoint
ALTER TABLE "organization_domain" ADD COLUMN IF NOT EXISTS "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_domain" ADD COLUMN IF NOT EXISTS "missing_since" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "organization_domain" ADD CONSTRAINT "organization_domain_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "organization_domain_proven" ON "organization_domain" USING btree ("domain") WHERE "organization_domain"."verified_at" is not null;