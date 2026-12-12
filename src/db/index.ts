import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** Create a Drizzle client. Callers that open one for a script should close it. */
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) {
    throw new Error("DATABASE_URL is not set. See .env.example.");
  }
  const client = postgres(url, { max: 10 });
  return { db: drizzle(client, { schema }), client };
}

export type Db = ReturnType<typeof createDb>["db"];

const globalForDb = globalThis as unknown as { talentzDb?: Db };

/**
 * The app's shared database client, created on first use (not at import, so
 * builds don't need a database) and reused across hot reloads in development.
 */
export function getDb(): Db {
  globalForDb.talentzDb ??= createDb().db;
  return globalForDb.talentzDb;
}

export { schema };
