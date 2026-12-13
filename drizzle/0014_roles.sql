-- V3 roles: "member" becomes "practitioner" (existing members keep the same
-- access under the new name) and "manager" is added. Renaming the enum value
-- in place keeps every existing row; nothing is dropped or recast.
ALTER TYPE "public"."member_role" RENAME VALUE 'member' TO 'practitioner';--> statement-breakpoint
ALTER TYPE "public"."member_role" ADD VALUE 'manager';--> statement-breakpoint
ALTER TABLE "colleague_invite" ALTER COLUMN "role" SET DEFAULT 'practitioner';
