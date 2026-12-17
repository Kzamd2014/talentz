ALTER TABLE "assessment" ADD COLUMN "report_shared_with_manager" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "report_shared_team_id" uuid;--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "report_sharing_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_report_shared_team_id_team_id_fk" FOREIGN KEY ("report_shared_team_id") REFERENCES "public"."team"("id") ON DELETE set null ON UPDATE no action;