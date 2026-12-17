CREATE TYPE "public"."successor_readiness" AS ENUM('ready_now', 'one_to_two_years', 'three_plus_years');--> statement-breakpoint
CREATE TABLE "key_role" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"team_id" uuid,
	"holder_person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "successor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"readiness" "successor_readiness" NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "successor_role_person" UNIQUE("role_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "key_role" ADD CONSTRAINT "key_role_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_role" ADD CONSTRAINT "key_role_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "key_role" ADD CONSTRAINT "key_role_holder_person_id_person_id_fk" FOREIGN KEY ("holder_person_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "successor" ADD CONSTRAINT "successor_role_id_key_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."key_role"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "successor" ADD CONSTRAINT "successor_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "key_role_org" ON "key_role" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "key_role_team" ON "key_role" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "successor_person" ON "successor" USING btree ("person_id");