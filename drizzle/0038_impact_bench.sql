CREATE TABLE "bench_snapshot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"roles" integer NOT NULL,
	"ready_now" integer NOT NULL,
	"no_successor" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bench_snapshot" ADD CONSTRAINT "bench_snapshot_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bench_snapshot_org_taken" ON "bench_snapshot" USING btree ("org_id","taken_at");