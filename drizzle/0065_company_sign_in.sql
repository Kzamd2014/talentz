-- Safe to run twice: a preview deploy may have run an earlier version of this on the same database.
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'company_sign_in_saved';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'company_sign_in_on';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'company_sign_in_off';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'company_sign_in_removed';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE IF NOT EXISTS 'company_sign_in_unlinked';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "company_connection" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"issuer" text NOT NULL,
	"client_id" text NOT NULL,
	"client_secret_encrypted" text NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"tested_at" timestamp with time zone,
	"enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "company_identity" (
	"org_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_identity_org_id_subject_pk" PRIMARY KEY("org_id","subject"),
	CONSTRAINT "company_identity_org_user" UNIQUE("org_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN IF NOT EXISTS "company_org_id" uuid;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "company_connection" ADD CONSTRAINT "company_connection_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "company_identity" ADD CONSTRAINT "company_identity_org_id_company_connection_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."company_connection"("org_id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "company_identity" ADD CONSTRAINT "company_identity_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;