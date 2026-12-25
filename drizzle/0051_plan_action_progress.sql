CREATE TABLE "plan_action_progress" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action_plan_id" uuid,
	"change_plan_id" uuid,
	"action_id" text NOT NULL,
	"status" "dev_action_status" NOT NULL,
	"done_on" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_action_progress_action_plan" UNIQUE("action_plan_id","action_id"),
	CONSTRAINT "plan_action_progress_change_plan" UNIQUE("change_plan_id","action_id"),
	CONSTRAINT "plan_action_progress_one_plan" CHECK (num_nonnulls("plan_action_progress"."action_plan_id", "plan_action_progress"."change_plan_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "plan_action_progress" ADD CONSTRAINT "plan_action_progress_action_plan_id_action_plan_id_fk" FOREIGN KEY ("action_plan_id") REFERENCES "public"."action_plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_action_progress" ADD CONSTRAINT "plan_action_progress_change_plan_id_change_plan_id_fk" FOREIGN KEY ("change_plan_id") REFERENCES "public"."change_plan"("id") ON DELETE cascade ON UPDATE no action;