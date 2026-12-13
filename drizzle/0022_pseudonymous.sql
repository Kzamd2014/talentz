ALTER TYPE "public"."activity_action" ADD VALUE 'pseudonymous_turned_on';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'pseudonymous_turned_off';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'name_revealed';--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "pseudonymous" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "code" text;--> statement-breakpoint
-- Existing rows get codes in a random order, so a code says nothing about the name or when they were added.
UPDATE "person" SET "code" = c.code FROM (SELECT "id", 'P-' || (1000 + row_number() OVER (PARTITION BY "org_id" ORDER BY random()))::text AS code FROM "person") c WHERE c."id" = "person"."id";--> statement-breakpoint
ALTER TABLE "person" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "stakeholder" ADD COLUMN "code" text;--> statement-breakpoint
-- Existing rows get codes in a random order, so a code says nothing about the name or when they were added.
UPDATE "stakeholder" SET "code" = c.code FROM (SELECT "id", 'S-' || (1000 + row_number() OVER (PARTITION BY "org_id" ORDER BY random()))::text AS code FROM "stakeholder") c WHERE c."id" = "stakeholder"."id";--> statement-breakpoint
ALTER TABLE "stakeholder" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_org_code" UNIQUE("org_id","code");--> statement-breakpoint
ALTER TABLE "stakeholder" ADD CONSTRAINT "stakeholder_org_code" UNIQUE("org_id","code");