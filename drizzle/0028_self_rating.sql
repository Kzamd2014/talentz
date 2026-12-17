CREATE TABLE "self_rating" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"rating" integer,
	"dont_know" boolean DEFAULT false NOT NULL,
	CONSTRAINT "self_rating_item" UNIQUE("assessment_id","item_id"),
	CONSTRAINT "self_rating_range" CHECK ("self_rating"."rating" IS NULL OR ("self_rating"."rating" >= 1 AND "self_rating"."rating" <= 5))
);
--> statement-breakpoint
ALTER TABLE "assessment" ADD COLUMN "self_rated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "self_rating" ADD CONSTRAINT "self_rating_assessment_id_assessment_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_rating" ADD CONSTRAINT "self_rating_item_id_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."item"("id") ON DELETE cascade ON UPDATE no action;