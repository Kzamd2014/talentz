CREATE TABLE "adoption_measure" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"change_id" uuid NOT NULL,
	"name" text NOT NULL,
	"unit" text,
	"target" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "adoption_value" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"measure_id" uuid NOT NULL,
	"recorded_on" date NOT NULL,
	"value" double precision NOT NULL,
	CONSTRAINT "adoption_value_day" UNIQUE("measure_id","recorded_on")
);
--> statement-breakpoint
ALTER TABLE "adoption_measure" ADD CONSTRAINT "adoption_measure_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adoption_measure" ADD CONSTRAINT "adoption_measure_change_id_change_id_fk" FOREIGN KEY ("change_id") REFERENCES "public"."change"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adoption_value" ADD CONSTRAINT "adoption_value_measure_id_adoption_measure_id_fk" FOREIGN KEY ("measure_id") REFERENCES "public"."adoption_measure"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "adoption_measure_change" ON "adoption_measure" USING btree ("change_id");