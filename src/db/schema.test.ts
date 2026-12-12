import { getTableColumns } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { draftAnswer, invite, response } from "./schema";

const columnNames = (table: Parameters<typeof getTableColumns>[0]) =>
  Object.values(getTableColumns(table)).map((column) => column.name);

describe("anonymity rules in the schema", () => {
  it("response has no link to an invite, email or person", () => {
    const names = columnNames(response);
    expect(names.sort()).toEqual(
      ["assessment_id", "group_tag", "id", "submitted_on"].sort(),
    );
    const foreignTables = getTableConfig(response).foreignKeys.map(
      (fk) => getTableConfig(fk.reference().foreignTable).name,
    );
    expect(foreignTables).toEqual(["assessment"]);
  });

  it("response stores only the submit date, not the time", () => {
    const { submittedOn } = getTableColumns(response);
    expect(submittedOn.getSQLType()).toBe("date");
  });

  it("invite records only whether it was used, never when", () => {
    const names = columnNames(invite);
    expect(names).toContain("used");
    for (const name of names) {
      expect(name).not.toMatch(/used_at|submitted|completed|responded/);
    }
  });

  it("in-progress answers belong to the invite, not to a response", () => {
    const foreignTables = getTableConfig(draftAnswer).foreignKeys.map(
      (fk) => getTableConfig(fk.reference().foreignTable).name,
    );
    expect(foreignTables.sort()).toEqual(["invite", "item"]);
  });
});
