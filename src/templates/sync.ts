import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import { template } from "@/db/schema";
import { bundledTemplates } from "./index";

/** Insert or update the bundled templates in the database. Safe to run repeatedly. */
export async function syncBundledTemplates(db: Db) {
  for (const t of bundledTemplates) {
    await db
      .insert(template)
      .values({
        key: t.key,
        orgId: null,
        name: t.name,
        description: t.description,
        kind: t.kind,
        license: t.license,
        content: t.content,
      })
      .onConflictDoUpdate({
        target: template.key,
        set: {
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          kind: sql`excluded.kind`,
          license: sql`excluded.license`,
          content: sql`excluded.content`,
        },
      });
  }
}
