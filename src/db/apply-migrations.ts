import { sql } from "drizzle-orm";
import type { MigrationMeta } from "drizzle-orm/migrator";
import type { Db } from "./index";

/**
 * Apply every migration the database hasn't had yet, in order, all or nothing.
 *
 * Drizzle's own migrate() applies only migrations dated after the last one
 * applied. When two branches each add one and the later-dated is merged
 * first, the other is skipped without a word and the app then fails on a
 * missing table. This looks each one up instead, in Drizzle's own table, so
 * databases set up either way carry on as they are. Returns how many ran.
 */
export async function applyMigrations(db: Db, migrations: MigrationMeta[], schema = "drizzle"): Promise<number> {
  const table = sql`${sql.identifier(schema)}.${sql.identifier("__drizzle_migrations")}`;
  return db.transaction(async (tx) => {
    // Two deployments at once take turns; the second finds nothing to do.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('talentz-migrations'))`);
    await tx.execute(sql`create schema if not exists ${sql.identifier(schema)}`);
    await tx.execute(sql`create table if not exists ${table} (id serial primary key, hash text not null, created_at bigint)`);
    const done = await tx.execute<{ hash: string; created_at: string }>(sql`select hash, created_at from ${table}`);
    // By date too, in case a file was tidied up after it ran.
    const hashes = new Set(done.map((d) => d.hash));
    const dates = new Set(done.map((d) => Number(d.created_at)));
    let ran = 0;
    for (const m of migrations) {
      if (hashes.has(m.hash) || dates.has(m.folderMillis)) continue;
      for (const statement of m.sql) await tx.execute(sql.raw(statement));
      await tx.execute(sql`insert into ${table} (hash, created_at) values (${m.hash}, ${m.folderMillis})`);
      ran++;
    }
    return ran;
  });
}
