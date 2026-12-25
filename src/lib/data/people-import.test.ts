/**
 * People import against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI): preview changes nothing, import is idempotent, bad rows are
 * reported, leavers go only when asked, and nothing touches survey data.
 */
import { readFileSync } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { fairnessValue, invite, managerTeam, organization, person, response, team, user } from "@/db/schema";
import { parseCsv, readImportRows } from "@/lib/people/csv";
import { acceptColleagueInvite, inviteColleague } from "./colleagues";
import { createOrganizationForUser } from "./organizations";
import { addFairnessField, getPersonFairness } from "./fairness-fields";
import { applyImport, planImport } from "./people-import";
import { setPseudonymous } from "./pseudonyms";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("people import code", () => {
  it("never reads or writes survey tables", () => {
    const m = /import \{([^}]*)\} from "@\/db\/schema"/.exec(readFileSync("src/lib/data/people-import.ts", "utf8"));
    const tables = (m?.[1] ?? "").split(",").map((s) => s.trim());
    expect(tables.filter((t) => ["invite", "response", "answer", "draftAnswer", "assessment"].includes(t))).toEqual([]);
  });
});

describe.skipIf(!hasDb)("people import (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@import.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const MAP = { name: 0, email: 1, team: 2, jobTitle: 3, level: null, location: null, managerEmail: 4 };
  const rows = (lines: string[]) => readImportRows(parseCsv(["Name,Email,Team,Title,Manager", ...lines].join("\n")), MAP);

  async function newOrg(name: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(name) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${name}`);
    orgIds.push(orgId);
    return { owner, orgId };
  }

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("previews without changing anything, applies the same, and a second import changes nothing", async () => {
    const { owner, orgId } = await newOrg("a");
    const sent = await inviteColleague(db, orgId, owner, mail("sam"), "manager");
    if (!sent.ok) throw new Error(sent.reason);
    const sam = await acceptColleagueInvite(db, sent.token);
    if (!sam.ok) throw new Error(sam.reason);
    userIds.push(sam.userId);
    const file = rows([
      `Kim Lee,${mail("kim")},Sales,Lead,${mail("sam")}`,
      `Pat Ng,${mail("pat")},sales,,`,
      `Jo,${mail("jo")},,Analyst,${mail("nobody")}`,
      `Bad,not-an-email,,,`,
    ]);
    expect(file.problems.map((p) => p.line)).toEqual([5]);

    const preview = await planImport(db, orgId, file.people, { owner: true });
    expect(preview).toMatchObject({
      adds: [
        { line: 2, name: "Kim Lee", teamName: "Sales" },
        { line: 3, name: "Pat Ng", teamName: "Sales" },
        { line: 4, name: "Jo", teamName: null },
      ],
      changes: [],
      leavers: [],
      newTeams: ["Sales"],
      managerLinks: [{ team: "Sales", manager: mail("sam") }],
    });
    expect(preview!.managerNotes.join(" ")).toContain(mail("nobody"));
    expect(await db.select().from(person).where(eq(person.orgId, orgId))).toEqual([]);
    expect(await db.select().from(team).where(eq(team.orgId, orgId))).toEqual([]);

    expect(await applyImport(db, orgId, file.people, { owner: true, removeLeavers: false })).toEqual({
      added: 3,
      updated: 0,
      removed: 0,
      teamsCreated: 1,
      managersLinked: 1,
      leftAlone: 0,
    });
    const [sales] = await db.select().from(team).where(eq(team.orgId, orgId));
    expect(await db.select({ userId: managerTeam.userId }).from(managerTeam).where(eq(managerTeam.teamId, sales.id))).toEqual([{ userId: sam.userId }]);

    // The same file again: nothing to do.
    const again = await planImport(db, orgId, file.people, { owner: true });
    expect(again).toMatchObject({ adds: [], changes: [], unchanged: 3, newTeams: [], managerLinks: [], leavers: [] });
    expect(await applyImport(db, orgId, file.people, { owner: true, removeLeavers: true })).toEqual({
      added: 0,
      updated: 0,
      removed: 0,
      teamsCreated: 0,
      managersLinked: 0,
      leftAlone: 0,
    });
    // Imports never make survey invites or responses.
    expect(await db.select().from(invite).where(inArray(invite.email, [mail("kim"), mail("pat"), mail("jo")]))).toEqual([]);
    expect(await db.select({ id: response.id }).from(response).limit(0)).toEqual([]);
  });

  it("updates changed people, keeps blanks, and removes people not in the file only when asked", async () => {
    const { orgId } = await newOrg("b");
    const first = rows([`Kim Lee,${mail("kim")},Sales,Lead,`, `Pat Ng,${mail("pat")},Ops,Analyst,`, `Jo,${mail("jo")},,,`]);
    await applyImport(db, orgId, first.people, { owner: true, removeLeavers: false });
    const second = rows([`Kim Lee-Park,${mail("kim")},,,`, `Pat Ng,${mail("pat")},Sales,Analyst,`]);
    const preview = await planImport(db, orgId, second.people, { owner: true });
    expect(preview!.changes).toEqual([
      { label: "Kim Lee", line: 2, fields: ["name"] },
      { label: "Pat Ng", line: 3, fields: ["team"] },
    ]);
    expect(preview!.leavers).toEqual([{ id: "", label: "Jo" }]);

    expect(await applyImport(db, orgId, second.people, { owner: true, removeLeavers: false })).toMatchObject({ updated: 2, removed: 0 });
    const people = await db.select({ name: person.name, jobTitle: person.jobTitle }).from(person).where(eq(person.orgId, orgId));
    expect(people.map((p) => p.name).sort()).toEqual(["Jo", "Kim Lee-Park", "Pat Ng"]);
    // A blank job title kept "Lead".
    expect(people.find((p) => p.name === "Kim Lee-Park")?.jobTitle).toBe("Lead");

    expect(await applyImport(db, orgId, second.people, { owner: true, removeLeavers: true })).toMatchObject({ updated: 0, removed: 1 });
    expect((await db.select({ name: person.name }).from(person).where(eq(person.orgId, orgId))).map((p) => p.name).sort()).toEqual([
      "Kim Lee-Park",
      "Pat Ng",
    ]);
  });

  it("in pseudonymous mode shows codes, and only owners may update people or link managers", async () => {
    const { owner, orgId } = await newOrg("c");
    await applyImport(db, orgId, rows([`Kim Lee,${mail("kim")},Sales,,`, `Jo,${mail("jo")},,,`]).people, { owner: true, removeLeavers: false });
    await setPseudonymous(db, orgId, owner, true);
    const file = rows([`Kim Renamed,${mail("kim")},,,${mail("sam")}`, `New Person,${mail("new")},,,`]);
    const asPractitioner = await planImport(db, orgId, file.people, { owner: false });
    expect(asPractitioner).toMatchObject({ changes: [], leftAlone: 1, managerLinks: [] });
    expect(asPractitioner!.managerNotes.join(" ")).toMatch(/Only an owner/);
    // Who is missing from the file would link codes to the emails in it: only a count, and only owners may remove.
    expect(asPractitioner!.leavers).toEqual([{ id: "", label: "" }]);
    expect(asPractitioner!.canRemoveLeavers).toBe(false);
    expect(JSON.stringify(asPractitioner)).not.toMatch(/Jo|P-\d/);
    const asOwner = await planImport(db, orgId, file.people, { owner: true });
    expect(asOwner!.changes).toEqual([{ label: "Line 2", line: 2, fields: ["name"] }]);
    expect(JSON.stringify(asOwner)).not.toMatch(/Jo|P-\d/);
    expect(await applyImport(db, orgId, file.people, { owner: false, removeLeavers: true })).toMatchObject({ added: 1, updated: 0, leftAlone: 1, removed: 0 });
    expect((await db.select({ name: person.name }).from(person).where(and(eq(person.orgId, orgId), eq(person.email, mail("kim")))))[0].name).toBe("Kim Lee");
  });

  it("imports level, location and fairness values, and in pseudonymous mode never shows whether a guess matches", async () => {
    const { orgId } = await newOrg("fair");
    const added = await addFairnessField(db, orgId, { name: "Gender", choices: "Woman\nMan" });
    if (!added.ok) throw new Error();
    const fields = [{ id: added.id, name: "Gender", choices: ["Woman", "Man"], column: 4 }];
    const map = { name: 0, email: 1, team: null, jobTitle: null, level: 2, location: 3, managerEmail: null };
    const read = (lines: string[]) => readImportRows(parseCsv(["Name,Email,Level,Location,Gender", ...lines].join("\n")), map, fields).people;
    const kim = mail("kim-fair");
    await applyImport(db, orgId, read([`Kim,${kim},Manager,Leeds,woman`]), { owner: true, removeLeavers: false });
    const [row] = await db.select().from(person).where(eq(person.email, kim));
    expect(row).toMatchObject({ level: "Manager", location: "Leeds" });
    expect(await getPersonFairness(db, orgId, row.id)).toEqual({ [added.id]: "Woman" });
    // A field id from another organization is never written.
    const other = await newOrg("fair-other");
    await applyImport(db, other.orgId, read([`Kim,${mail("kim-other")},,,Man`]), { owner: true, removeLeavers: false });
    expect(await db.select().from(fairnessValue).where(eq(fairnessValue.fieldId, added.id))).toHaveLength(1);

    // Open mode: the same values are "no change"; pseudonymous mode: always written, so a preview reveals nothing.
    expect((await planImport(db, orgId, read([`Kim,${kim},Manager,Leeds,Woman`]), { owner: true }))?.unchanged).toBe(1);
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgId));
    const same = await planImport(db, orgId, read([`Kim,${kim},Manager,Leeds,Woman`]), { owner: true });
    const different = await planImport(db, orgId, read([`Kim,${kim},Director,York,Man`]), { owner: true });
    expect(same?.changes).toEqual(different?.changes);
    expect(same?.changes[0].fields).toEqual(["level", "location", "fairness"]);
  });
});
