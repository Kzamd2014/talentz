/**
 * Hosted databases only run a migration that is dated after the last one they
 * ran, and skip any other without an error. New databases run them all, so
 * nothing else would notice. This matters when two branches each add one.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";

describe("migrations", () => {
  it("are dated in the order they run, so a hosted database never skips one", () => {
    const outOfOrder = journal.entries.filter((e, n) => n > 0 && e.when <= journal.entries[n - 1].when).map((e) => e.tag);
    expect(outOfOrder, 'Set "when" in drizzle/meta/_journal.json later than the migration before it.').toEqual([]);
  });

  it("each have a file and their own number", () => {
    for (const { tag } of journal.entries) expect(existsSync(`drizzle/${tag}.sql`), tag).toBe(true);
    const numbers = journal.entries.map((e) => e.tag.slice(0, 4));
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});
