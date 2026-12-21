ALTER TYPE "public"."activity_action" ADD VALUE 'fairness_field_added';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'fairness_field_changed';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'fairness_field_removed';--> statement-breakpoint
CREATE TABLE "fairness_field" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"choices" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fairness_field_org_name" UNIQUE("org_id","name")
);
--> statement-breakpoint
CREATE TABLE "fairness_value" (
	"field_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "fairness_value_field_id_person_id_pk" PRIMARY KEY("field_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "level" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "fairness_field" ADD CONSTRAINT "fairness_field_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fairness_value" ADD CONSTRAINT "fairness_value_field_id_fairness_field_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."fairness_field"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fairness_value" ADD CONSTRAINT "fairness_value_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fairness_value_person" ON "fairness_value" USING btree ("person_id");