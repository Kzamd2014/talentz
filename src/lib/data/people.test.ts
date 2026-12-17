/**
 * People and teams against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI). Also checks the line between named people data and
 * anonymous survey data: no people table links to invites, responses or
 * answers, and adding people or invites never creates the other.
 */
import { readFileSync } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { aiThemes, answer, assessment, draftAnswer, invite, managerTeam, organization, person, response, team, user } from "@/db/schema";
import { parsePeopleList } from "@/lib/people/validate";
import { acceptColleagueInvite, inviteColleague, removeColleague } from "./colleagues";
import { addInvites } from "./invites";
import { createOrganizationForUser } from "./organizations";
import {
  addPerson,
  createTeam,
  exportPerson,
  deleteTeam,
  getPerson,
  getTeam,
  listManagers,
  listPeople,
  listTeams,
  pastePeople,
  removePerson,
  setTeamManagers,
  updatePerson,
  updateTeam,
} from "./people";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("people tables stay apart from survey data", () => {
  it("no people or team table references an invite, response or answer", () => {
    for (const table of [person, team, managerTeam]) {
      const targets = getTableConfig(table).foreignKeys.map((fk) => getTableConfig(fk.reference().foreignTable).name);
      expect(targets.filter((t) => ["invite", "response", "answer", "draft_answer", "assessment"].includes(t))).toEqual([]);
    }
  });

  it("no survey table references people or teams", () => {
    for (const table of [invite, response, answer, draftAnswer, aiThemes, assessment]) {
      const targets = getTableConfig(table).foreignKeys
        // Release 4: a 360 is an assessment about one named person, on purpose, which they may share with their
        // team's managers. Invites, responses and answers still never reference people or teams.
        .filter((fk) => !(table === assessment && ["subject_person_id", "report_shared_team_id"].includes(fk.reference().columns.map((c) => c.name).join())))
        .map((fk) => getTableConfig(fk.reference().foreignTable).name);
      expect(targets.filter((t) => ["person", "team", "manager_team"].includes(t))).toEqual([]);
    }
  });

  it("the people data code never touches survey tables, and survey code never touches people", () => {
    const schemaImports = (file: string) => {
      const m = /import \{([^}]*)\} from "@\/db\/schema"/.exec(readFileSync(file, "utf8"));
      return (m?.[1] ?? "").split(",").map((s) => s.replace(/^type\s+/, "").trim()).filter(Boolean);
    };
    const survey = ["invite", "response", "answer", "draftAnswer", "assessment", "item", "aiThemes"];
    expect(schemaImports("src/lib/data/people.ts").filter((t) => survey.includes(t))).toEqual([]);
    const surveySide = ["src/lib/data/invites.ts", "src/lib/data/survey.ts", "src/lib/data/results.ts", "src/lib/data/ai.ts", "src/lib/data/plan.ts", "src/lib/data/readiness.ts", "src/lib/data/reruns.ts"];
    for (const file of surveySide) {
      expect(schemaImports(file).filter((t) => ["person", "team", "managerTeam"].includes(t)), file).toEqual([]);
    }
  });
});

describe.skipIf(!hasDb)("people and teams (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@people.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  async function newOrg(name: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(name) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${name}`);
    orgIds.push(orgId);
    return { owner, orgId };
  }
  async function newManager(orgId: string, owner: string, name: string) {
    const sent = await inviteColleague(db, orgId, owner, mail(name), "manager");
    if (!sent.ok) throw new Error(sent.reason);
    const joined = await acceptColleagueInvite(db, sent.token);
    if (!joined.ok) throw new Error(joined.reason);
    userIds.push(joined.userId);
    return joined.userId;
  }

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("adds, edits and deletes teams; a name or survey group belongs to one team only", async () => {
    const { orgId } = await newOrg("t");
    const sales = await createTeam(db, orgId, { name: "Sales", groupTags: ["Sales East", "Sales West"] });
    if (!sales.ok) throw new Error(sales.reason);
    expect(await createTeam(db, orgId, { name: "sales", groupTags: [] })).toEqual({ ok: false, reason: "name-taken" });
    expect(await createTeam(db, orgId, { name: "East", groupTags: ["sales east"] })).toEqual({
      ok: false,
      reason: "tag-taken",
      tag: "sales east",
      team: "Sales",
    });
    const ops = await createTeam(db, orgId, { name: "Ops", groupTags: ["Ops"] });
    if (!ops.ok) throw new Error(ops.reason);
    expect(await updateTeam(db, orgId, ops.id, { name: "Operations", groupTags: ["Ops", "Sales West"] })).toMatchObject({ reason: "tag-taken" });
    expect(await updateTeam(db, orgId, sales.id, { name: "Sales", groupTags: ["Sales East"] })).toEqual({ ok: true, id: sales.id });
    expect(await updateTeam(db, orgId, ops.id, { name: "Operations", groupTags: ["Ops", "Sales West"] })).toEqual({ ok: true, id: ops.id });
    expect((await listTeams(db, orgId)).map((t) => [t.name, t.groupTags])).toEqual([
      ["Operations", ["Ops", "Sales West"]],
      ["Sales", ["Sales East"]],
    ]);

    // Deleting a team keeps its people, with no team.
    const kim = await addPerson(db, orgId, { name: "Kim", email: mail("kim"), jobTitle: null, teamId: ops.id });
    if (!kim.ok) throw new Error(kim.reason);
    expect((await getTeam(db, orgId, ops.id))?.people).toBe(1);
    expect(await deleteTeam(db, orgId, ops.id)).toBe("Operations");
    expect(await getPerson(db, orgId, kim.id)).toMatchObject({ name: "Kim", teamId: null, teamName: null });
  });

  it("adds, edits and removes people; an email is on the list once", async () => {
    const { orgId } = await newOrg("p");
    const t = await createTeam(db, orgId, { name: "Sales", groupTags: [] });
    if (!t.ok) throw new Error(t.reason);
    const kim = await addPerson(db, orgId, { name: "Kim Lee", email: mail("kim"), jobTitle: "Lead", teamId: t.id });
    if (!kim.ok) throw new Error(kim.reason);
    expect(await addPerson(db, orgId, { name: "Other Kim", email: mail("kim"), jobTitle: null, teamId: null })).toEqual({ ok: false, reason: "email-taken" });
    const pat = await addPerson(db, orgId, { name: "Pat", email: mail("pat"), jobTitle: null, teamId: null });
    if (!pat.ok) throw new Error(pat.reason);
    expect(await updatePerson(db, orgId, pat.id, { name: "Pat", email: mail("kim"), jobTitle: null, teamId: null })).toEqual({ ok: false, reason: "email-taken" });
    expect(await updatePerson(db, orgId, pat.id, { name: "Pat Ng", email: mail("pat"), jobTitle: "Analyst", teamId: t.id })).toEqual({ ok: true, id: pat.id, code: expect.stringMatching(/^P-\d{4}$/) });
    expect((await listPeople(db, orgId)).map((p) => [p.name, p.teamName, p.jobTitle])).toEqual([
      ["Kim Lee", "Sales", "Lead"],
      ["Pat Ng", "Sales", "Analyst"],
    ]);
    // Before removal, what Talentz holds about them can be downloaded; not from another organization.
    expect(await exportPerson(db, orgId, pat.id, new Date("2026-12-13T00:00:00Z"))).toMatchObject({
      organization: "Org p",
      exportedAt: "2026-12-13T00:00:00.000Z",
      person: { name: "Pat Ng", email: mail("pat"), team: "Sales", jobTitle: "Analyst" },
    });
    const elsewhere = await newOrg("p-other");
    expect(await exportPerson(db, elsewhere.orgId, pat.id)).toBeNull();
    expect(await removePerson(db, orgId, pat.id)).toBe("Pat Ng");
    expect(await getPerson(db, orgId, pat.id)).toBeNull();
    expect(await exportPerson(db, orgId, pat.id)).toBeNull();
    expect(await removePerson(db, orgId, pat.id)).toBeNull();
    expect((await listPeople(db, orgId)).map((p) => p.name)).toEqual(["Kim Lee"]);
  });

  it("saves a pasted list: adds new people, updates known ones, creates missing teams", async () => {
    const { orgId } = await newOrg("paste");
    await addPerson(db, orgId, { name: "Kim", email: mail("kim"), jobTitle: "Lead", teamId: null });
    const parsed = parsePeopleList(
      [`Kim Lee, ${mail("kim")}, Sales`, `Pat, ${mail("pat")}, sales, Analyst`, `Jo, ${mail("jo")}`, "bad row"].join("\n"),
    );
    expect(parsed.problems.map((p) => p.line)).toEqual([4]);
    expect(await pastePeople(db, orgId, parsed.people)).toEqual({ added: 2, updated: 1, teamsCreated: ["Sales"], leftAlone: 0 });
    expect((await listPeople(db, orgId)).map((p) => [p.name, p.teamName, p.jobTitle])).toEqual([
      ["Jo", null, null],
      ["Kim Lee", "Sales", "Lead"],
      ["Pat", "Sales", "Analyst"],
    ]);
  });

  it("only owners assign managers to teams, and only people with the manager role", async () => {
    const { owner, orgId } = await newOrg("m");
    const max = await newManager(orgId, owner, "max");
    const t = await createTeam(db, orgId, { name: "Sales", groupTags: [] });
    if (!t.ok) throw new Error(t.reason);
    expect(await listManagers(db, orgId)).toEqual([{ id: max, email: mail("max") }]);
    expect(await setTeamManagers(db, orgId, max, t.id, [max])).toBe("not-owner");
    expect(await setTeamManagers(db, orgId, owner, t.id, [owner])).toBe("not-manager");
    expect(await setTeamManagers(db, orgId, owner, t.id, [max])).toBe("ok");
    expect((await getTeam(db, orgId, t.id))?.managerIds).toEqual([max]);
    // A manager removed from the organization no longer looks after the team.
    expect(await removeColleague(db, orgId, owner, max)).toBe("ok");
    expect((await getTeam(db, orgId, t.id))?.managerIds).toEqual([]);
  });

  it("keeps every organization's people and teams to itself", async () => {
    const a = await newOrg("iso-a");
    const b = await newOrg("iso-b");
    const bManager = await newManager(b.orgId, b.owner, "iso-bm");
    const tA = await createTeam(db, a.orgId, { name: "Sales", groupTags: ["Sales"] });
    const tB = await createTeam(db, b.orgId, { name: "Sales", groupTags: ["Sales"] });
    if (!tA.ok || !tB.ok) throw new Error("team");
    const pA = await addPerson(db, a.orgId, { name: "Kim", email: mail("iso"), jobTitle: null, teamId: tA.id });
    if (!pA.ok) throw new Error(pA.reason);
    // The same email can be on two organizations' lists.
    expect((await addPerson(db, b.orgId, { name: "Kim", email: mail("iso"), jobTitle: null, teamId: null })).ok).toBe(true);
    // B can't put its person in A's team, or touch A's rows.
    expect(await addPerson(db, b.orgId, { name: "X", email: mail("x"), jobTitle: null, teamId: tA.id })).toEqual({ ok: false, reason: "no-team" });
    expect(await getPerson(db, b.orgId, pA.id)).toBeNull();
    expect(await updatePerson(db, b.orgId, pA.id, { name: "Y", email: mail("y"), jobTitle: null, teamId: null })).toEqual({ ok: false, reason: "not-found" });
    expect(await removePerson(db, b.orgId, pA.id)).toBeNull();
    expect(await getTeam(db, b.orgId, tA.id)).toBeNull();
    expect(await updateTeam(db, b.orgId, tA.id, { name: "Z", groupTags: [] })).toEqual({ ok: false, reason: "not-found" });
    expect(await deleteTeam(db, b.orgId, tA.id)).toBeNull();
    expect(await setTeamManagers(db, b.orgId, b.owner, tA.id, [])).toBe("not-found");
    expect(await setTeamManagers(db, a.orgId, a.owner, tA.id, [bManager])).toBe("not-manager");
    expect((await listPeople(db, a.orgId)).map((p) => p.id)).toEqual([pA.id]);
    expect((await listTeams(db, a.orgId)).map((t) => t.id)).toEqual([tA.id]);
  });

  it("adding survey invites creates no people, and adding people creates no invites", async () => {
    const { orgId } = await newOrg("sep");
    const [a] = await db.insert(assessment).values({ orgId, name: "Pulse" }).returning({ id: assessment.id });
    expect(await addInvites(db, orgId, a.id, [{ email: mail("r1"), group: "Sales", line: 1 }])).toMatchObject({ ok: true, added: 1 });
    expect(await listPeople(db, orgId)).toEqual([]);
    await addPerson(db, orgId, { name: "Kim", email: mail("r2"), jobTitle: null, teamId: null });
    const invites = await db.select({ email: invite.email }).from(invite).where(and(eq(invite.assessmentId, a.id)));
    expect(invites.map((i) => i.email)).toEqual([mail("r1")]);
  });
});
