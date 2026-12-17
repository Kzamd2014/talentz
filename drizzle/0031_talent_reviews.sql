CREATE TYPE "public"."talent_level" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."talent_review_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TABLE "talent_placement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"team_id" uuid,
	"performance" "talent_level",
	"potential" "talent_level",
	"note" text DEFAULT '' NOT NULL,
	"proposed_performance" "talent_level",
	"proposed_potential" "talent_level",
	"proposed_note" text DEFAULT '' NOT NULL,
	"proposed_by" text,
	"proposed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_placement_person" UNIQUE("review_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "talent_review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"review_on" date NOT NULL,
	"status" "talent_review_status" DEFAULT 'open' NOT NULL,
	"previous_review_id" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talent_review_team" (
	"review_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	CONSTRAINT "talent_review_team_review_id_team_id_pk" PRIMARY KEY("review_id","team_id")
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "retention_review_months" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "talent_placement" ADD CONSTRAINT "talent_placement_review_id_talent_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."talent_review"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_placement" ADD CONSTRAINT "talent_placement_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_placement" ADD CONSTRAINT "talent_placement_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_placement" ADD CONSTRAINT "talent_placement_proposed_by_user_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_review" ADD CONSTRAINT "talent_review_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_review" ADD CONSTRAINT "talent_review_previous_review_id_talent_review_id_fk" FOREIGN KEY ("previous_review_id") REFERENCES "public"."talent_review"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_review_team" ADD CONSTRAINT "talent_review_team_review_id_talent_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."talent_review"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_review_team" ADD CONSTRAINT "talent_review_team_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "talent_placement_person_id" ON "talent_placement" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "talent_review_org" ON "talent_review" USING btree ("org_id");