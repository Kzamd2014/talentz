-- Safe to run twice: a preview deployment may already have run it.
CREATE TABLE IF NOT EXISTS "role_path_step" (
	"from_id" uuid NOT NULL,
	"to_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_path_step_from_id_to_id_pk" PRIMARY KEY("from_id","to_id"),
	CONSTRAINT "role_path_step_not_self" CHECK ("role_path_step"."from_id" <> "role_path_step"."to_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_profile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"family" text DEFAULT '' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_profile_competency" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"level" integer NOT NULL,
	"looks_like" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "role_profile_competency_level" CHECK ("role_profile_competency"."level" BETWEEN 1 AND 5)
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "role_path_step" ADD CONSTRAINT "role_path_step_from_id_role_profile_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."role_profile"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "role_path_step" ADD CONSTRAINT "role_path_step_to_id_role_profile_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."role_profile"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "role_profile" ADD CONSTRAINT "role_profile_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "role_profile_competency" ADD CONSTRAINT "role_profile_competency_profile_id_role_profile_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."role_profile"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "role_path_step_to" ON "role_path_step" USING btree ("to_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "role_profile_org_title" ON "role_profile" USING btree ("org_id",lower("title"));--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "role_profile_competency_name" ON "role_profile_competency" USING btree ("profile_id",lower("name"));