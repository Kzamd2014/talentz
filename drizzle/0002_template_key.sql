ALTER TABLE "template" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "template" ADD CONSTRAINT "template_key_unique" UNIQUE("key");