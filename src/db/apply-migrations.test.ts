// @vitest-environment node
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyMigrations } from "./apply-migrations";
import { createDb } from "./index";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("applying migrations (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const name = `migrations_test_${Date.now()}`;
  const drop = () => db.execute(sql`drop schema if exists ${sql.identifier(name)} cascade`);
  const m = (date: number, table: string) => ({
    folderMillis: date,
    hash: `hash-${table}`,
    bps: true,
    sql: [`create table "${name}"."${table}" (id int)`],
  });
  const tables = async () =>
    (await db.execute<{ t: string }>(sql`select table_name as t from information_schema.tables where table_schema = ${name} order by 1`)).map((r) => r.t);

  beforeAll(drop);
  afterAll(async () => {
    await drop();
    await client.end();
  });

  it("runs one that was merged late, even though a later-dated one ran first", async () => {
    expect(await applyMigrations(db, [m(100, "first"), m(300, "third")], name)).toBe(2);
    expect(await applyMigrations(db, [m(100, "first"), m(200, "second"), m(300, "third")], name)).toBe(1);
    expect(await tables()).toEqual(["__drizzle_migrations", "first", "second", "third"]);
    expect(await applyMigrations(db, [m(100, "first"), m(200, "second"), m(300, "third")], name)).toBe(0);
  });

  it("changes nothing when one fails", async () => {
    const broken = { ...m(500, "fifth"), sql: ["select nonsense"] };
    await expect(applyMigrations(db, [m(400, "fourth"), broken], name)).rejects.toThrow();
    expect(await tables()).not.toContain("fourth");
  });

  it("finds nothing to do in a database set up with Drizzle's own migrate", async () => {
    await migrate(db, { migrationsFolder: "./drizzle" });
    expect(await applyMigrations(db, readMigrationFiles({ migrationsFolder: "./drizzle" }))).toBe(0);
  });
});
