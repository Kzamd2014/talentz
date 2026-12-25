ALTER TYPE "public"."activity_action" ADD VALUE 'directory_departments';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'directory_applied';--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "directory_id" text;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_org_directory" UNIQUE("org_id","directory_id");