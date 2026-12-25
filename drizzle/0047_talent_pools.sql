CREATE TABLE "talent_pool" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"purpose" text DEFAULT '' NOT NULL,
	"ready_aim" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_pool_ready_aim" CHECK ("talent_pool"."ready_aim" BETWEEN 1 AND 99)
);
--> statement-breakpoint
CREATE TABLE "talent_pool_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pool_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"readiness" "successor_readiness" NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_pool_member_pool_person" UNIQUE("pool_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "talent_pool" ADD CONSTRAINT "talent_pool_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_pool_member" ADD CONSTRAINT "talent_pool_member_pool_id_talent_pool_id_fk" FOREIGN KEY ("pool_id") REFERENCES "public"."talent_pool"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talent_pool_member" ADD CONSTRAINT "talent_pool_member_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "talent_pool_org" ON "talent_pool" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "talent_pool_member_person" ON "talent_pool_member" USING btree ("person_id");