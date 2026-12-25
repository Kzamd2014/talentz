CREATE TYPE "public"."directory_provider" AS ENUM('microsoft', 'google');--> statement-breakpoint
CREATE TYPE "public"."directory_status" AS ENUM('connected', 'needs_reconnect');--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'directory_connected';--> statement-breakpoint
ALTER TYPE "public"."activity_action" ADD VALUE 'directory_disconnected';--> statement-breakpoint
CREATE TABLE "directory_connection" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"provider" "directory_provider" NOT NULL,
	"directory_org_id" text NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"departments" jsonb,
	"connected_by" text,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "directory_status" DEFAULT 'connected' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "directory_connection" ADD CONSTRAINT "directory_connection_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "directory_connection" ADD CONSTRAINT "directory_connection_connected_by_user_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;