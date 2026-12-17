-- API keys are now stored as SHA-256 hashes instead of scrypt (Release 4 security review).
-- Keys made before this change can't be checked any more, so they are revoked; owners make new ones.
UPDATE "api_key" SET "revoked_at" = now() WHERE "revoked_at" IS NULL;
