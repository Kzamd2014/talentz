CREATE TYPE "public"."dev_note_author" AS ENUM('person', 'practitioner', 'manager');--> statement-breakpoint
CREATE TABLE "dev_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"author" "dev_note_author" NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dev_goal" ADD COLUMN "self_level" integer;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "link_token_hash" text;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "link_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "link_kind" text;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "notice_accepted_via" text;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "notice_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "shared_with_manager" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "sharing_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dev_note" ADD CONSTRAINT "dev_note_plan_id_dev_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."dev_plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dev_note_plan" ON "dev_note" USING btree ("plan_id","created_at");--> statement-breakpoint
ALTER TABLE "dev_plan" ADD CONSTRAINT "dev_plan_link_token_hash_unique" UNIQUE("link_token_hash");--> statement-breakpoint
ALTER TABLE "dev_goal" ADD CONSTRAINT "dev_goal_self_level" CHECK ("dev_goal"."self_level" IS NULL OR "dev_goal"."self_level" BETWEEN 1 AND 5);