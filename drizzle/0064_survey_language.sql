ALTER TABLE "assessment" ADD COLUMN IF NOT EXISTS "language" text DEFAULT 'en' NOT NULL;
