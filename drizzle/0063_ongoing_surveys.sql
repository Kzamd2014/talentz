-- Safe to run twice: a preview deploy may have run it before.
ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "ongoing" boolean DEFAULT false NOT NULL;
