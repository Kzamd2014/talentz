ALTER TYPE "public"."activity_action" ADD VALUE 'person_exported';--> statement-breakpoint
ALTER TABLE "dev_plan" ADD COLUMN "shared_team_id" uuid;--> statement-breakpoint
ALTER TABLE "dev_plan" ADD CONSTRAINT "dev_plan_shared_team_id_team_id_fk" FOREIGN KEY ("shared_team_id") REFERENCES "public"."team"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "dev_plan" SET "shared_team_id" = "person"."team_id" FROM "person" WHERE "person"."id" = "dev_plan"."person_id" AND "dev_plan"."shared_with_manager" = true;
