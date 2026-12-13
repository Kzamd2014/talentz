CREATE TYPE "public"."dev_check_in_rhythm" AS ENUM('none', 'monthly', 'quarterly', 'review_date');--> statement-breakpoint
CREATE TABLE "dev_check_in" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"held_on" date NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dev_check_in_level" (
	"check_in_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"level" integer NOT NULL,
	CONSTRAINT "dev_check_in_level_check_in_id_goal_id_pk" PRIMARY KEY("check_in_id","goal_id"),
	CONSTRAINT "dev_check_in_level_range" CHECK ("dev_check_in_level"."level" BETWEEN 1 AND 5)
);
--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "check_in_rhythm" "dev_check_in_rhythm" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "next_check_in_on" date;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "reminder_sent_for" date;--> statement-breakpoint
ALTER TABLE "dev_check_in" ADD CONSTRAINT "dev_check_in_plan_id_dev_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."dev_plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dev_check_in_level" ADD CONSTRAINT "dev_check_in_level_check_in_id_dev_check_in_id_fk" FOREIGN KEY ("check_in_id") REFERENCES "public"."dev_check_in"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dev_check_in_level" ADD CONSTRAINT "dev_check_in_level_goal_id_dev_goal_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."dev_goal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dev_check_in_plan" ON "dev_check_in" USING btree ("plan_id","held_on");--> statement-breakpoint
CREATE INDEX "dev_check_in_level_goal" ON "dev_check_in_level" USING btree ("goal_id");