/** Two branches can each add a migration with the same number, or lose a file when they merge. */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";

describe("migrations", () => {
  it("each have a file and their own number", () => {
    for (const { tag } of journal.entries) expect(existsSync(`drizzle/${tag}.sql`), tag).toBe(true);
    const numbers = journal.entries.map((e) => e.tag.slice(0, 4));
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});
