/** Apply any pending database migrations from ./drizzle. Safe to run repeatedly. */
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./index";

async function main() {
  const { db, client } = createDb();
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
    console.log("Database is up to date.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
