/** Apply any pending database migrations from ./drizzle. Safe to run repeatedly. */
import { readMigrationFiles } from "drizzle-orm/migrator";
import { syncBundledTemplates } from "../templates/sync";
import { applyMigrations } from "./apply-migrations";
import { createDb } from "./index";

async function main() {
  // Hosted Postgres (e.g. Neon) may give a direct, unpooled address for migrations.
  const { db, client } = createDb(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);
  try {
    await applyMigrations(db, readMigrationFiles({ migrationsFolder: "./drizzle" }));
    await syncBundledTemplates(db);
    console.log("Database is up to date and bundled templates are loaded.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
