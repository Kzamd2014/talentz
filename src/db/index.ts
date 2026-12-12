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

export { schema };
