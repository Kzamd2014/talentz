CREATE TABLE "change_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"change_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"generated_by" "plan_source" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "change_plan_change_id_unique" UNIQUE("change_id")
);
--> statement-breakpoint
ALTER TABLE "change_plan" ADD CONSTRAINT "change_plan_change_id_change_id_fk" FOREIGN KEY ("change_id") REFERENCES "public"."change"("id") ON DELETE cascade ON UPDATE no action;