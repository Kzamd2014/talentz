CREATE TYPE "public"."dev_action_kind" AS ENUM('on_the_job', 'with_others', 'learning');--> statement-breakpoint
CREATE TYPE "public"."dev_action_status" AS ENUM('not_started', 'in_progress', 'done');--> statement-breakpoint
CREATE TYPE "public"."dev_plan_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TABLE "dev_action" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL,
	"text" text NOT NULL,
	"kind" "dev_action_kind" NOT NULL,
	"due_on" date,
	"status" "dev_action_status" DEFAULT 'not_started' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dev_goal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"competency" text NOT NULL,
	"current_level" integer NOT NULL,
	"target_level" integer NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dev_goal_levels" CHECK ("dev_goal"."current_level" BETWEEN 1 AND 5 AND "dev_goal"."target_level" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "dev_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"title" text NOT NULL,
	"review_on" date,
	"status" "dev_plan_status" DEFAULT 'open' NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dev_action" ADD CONSTRAINT "dev_action_goal_id_dev_goal_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."dev_goal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dev_goal" ADD CONSTRAINT "dev_goal_plan_id_dev_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."dev_plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD CONSTRAINT "dev_plan_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD CONSTRAINT "dev_plan_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dev_action_goal" ON "dev_action" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "dev_goal_plan" ON "dev_goal" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "dev_plan_org" ON "dev_plan" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "dev_plan_person" ON "dev_plan" USING btree ("person_id");