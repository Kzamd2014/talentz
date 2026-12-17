CREATE TABLE "calibration_move" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"review_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"moved_by" text,
	"moved_by_email" text NOT NULL,
	"from_performance" "talent_level",
	"from_potential" "talent_level",
	"to_performance" "talent_level" NOT NULL,
	"to_potential" "talent_level" NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization" ADD COLUMN "talent_spread_guide" jsonb;--> statement-breakpoint
ALTER TABLE "talent_review" ADD COLUMN "shared_view" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calibration_move" ADD CONSTRAINT "calibration_move_review_id_talent_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."talent_review"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_move" ADD CONSTRAINT "calibration_move_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calibration_move" ADD CONSTRAINT "calibration_move_moved_by_user_id_fk" FOREIGN KEY ("moved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calibration_move_review" ON "calibration_move" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "calibration_move_person" ON "calibration_move" USING btree ("person_id");