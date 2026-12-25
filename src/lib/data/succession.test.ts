/**
 * Succession: roles and successors can be added, edited and removed; removing
 * a person from People leaves their roles (with no holder) and drops their
 * successor entries; managers see only roles on their own teams, read-only,
 * with only their own people named and no notes; pseudonymous codes; and
 * nothing reads survey or 360 answers. Database tests skip without DATABASE_URL.
 */
import { readFileSync } from "node:fs";
import { eq, getTableColumns, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { keyRole, managerTeam, organization, successor, team, user } from "@/db/schema";
import { createOrganizationForUser } from "./organizations";
import { addPerson, exportPerson, removePerson } from "./people";
import {
  addSuccessor,
  candidates,
  createRole,
  deleteRole,
  getManagerRole,
  getPlanRoles,
  getRole,
  listManagerRoles,
  listRoles,
  readReadiness,
  removeSuccessor,
  successionSummary,
  updateRole,
  updateSuccessor,
} from "./succession";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("succession code", () => {
  it("never reads survey or 360 answers, and has no flight-risk fields", () => {
    const src = readFileSync("src/lib/data/succession.ts", "utf8");
    expect(src).not.toMatch(/\b(answer|response|invite|selfRating|get360Results|getResults)\b/);
    const columns = [...Object.keys(getTableColumns(keyRole)), ...Object.keys(getTableColumns(successor))];
    expect(columns.filter((c) => /flight|regret|risk|loss/i.test(c))).toEqual([]);
  });
  it("reads readiness strictly", () => {
    expect(readReadiness("ready_now")).toBe("ready_now");
    expect(readReadiness("soon")).toBeNull();
  });
  it("summarizes roles with no one ready now", () => {
    const summary = successionSummary([
      { id: "a", title: "CFO", team: null, holder: null, bench: { readyNow: 0, readyLater: 0 } },
      { id: "b", title: "COO", team: null, holder: null, bench: { readyNow: 0, readyLater: 2 } },
      { id: "c", title: "CTO", team: null, holder: null, bench: { readyNow: 1, readyLater: 0 } },
    ]);
    expect(summary).toEqual({ roles: 3, noReadyNow: [{ id: "a", title: "CFO", team: null }, { id: "b", title: "COO", team: null }], noSuccessor: 1 });
  });
});

describe.skipIf(!hasDb)("succession (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@succession.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function setUp(tag: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(tag) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${tag}`);
    orgIds.push(orgId);
    const [sales] = await db.insert(team).values({ orgId, name: "Sales" }).returning();
    const [ops] = await db.insert(team).values({ orgId, name: "Ops" }).returning();
    const add = async (name: string, teamId: string) => {
      const p = await addPerson(db, orgId, { name, email: mail(`${name}-${tag}`), jobTitle: null, teamId });
      if (!p.ok) throw new Error(p.reason);
      return p.id;
    };
    const managerId = crypto.randomUUID();
    await db.insert(user).values({ id: managerId, name: "Sam", email: mail(`sam-${tag}`), organizationId: orgId, organizationRole: "manager" });
    userIds.push(managerId);
    await db.insert(managerTeam).values({ userId: managerId, teamId: sales.id });
    return { orgId, sales: sales.id, ops: ops.id, ana: await add("Ana", sales.id), ben: await add("Ben", sales.id), cy: await add("Cy", ops.id), managerId };
  }

  it("adds, edits and removes roles and successors", async () => {
    const o = await setUp("crud");
    expect(await createRole(db, o.orgId, { title: "  ", teamId: null, holderPersonId: null })).toEqual({ ok: false, reason: "title" });
    const made = await createRole(db, o.orgId, { title: " Head  of Sales ", teamId: o.sales, holderPersonId: o.ana });
    if (!made.ok) throw new Error();
    expect(await addSuccessor(db, o.orgId, made.id, o.ana, { readiness: "ready_now", note: "" })).toBe("holder");
    expect(await addSuccessor(db, o.orgId, made.id, o.ben, { readiness: "ready_now", note: " Led the east region " })).toBe("ok");
    expect(await addSuccessor(db, o.orgId, made.id, o.ben, { readiness: "three_plus_years", note: "" })).toBe("duplicate");
    expect(await addSuccessor(db, o.orgId, made.id, o.cy, { readiness: "one_to_two_years", note: "x".repeat(501) })).toBe("note");
    expect(await addSuccessor(db, o.orgId, made.id, o.cy, { readiness: "one_to_two_years", note: "" })).toBe("ok");

    let role = await getRole(db, o.orgId, made.id);
    expect(role).toMatchObject({ title: "Head of Sales", team: "Sales", holder: "Ana", bench: { readyNow: 1, readyLater: 1 } });
    expect(role?.successors.map((s) => [s.person, s.readiness, s.note])).toEqual([
      ["Ben", "ready_now", "Led the east region"],
      ["Cy", "one_to_two_years", ""],
    ]);
    expect((await candidates(db, o.orgId, made.id)).map((c) => c.label)).toEqual([]);

    const cy = role!.successors.find((s) => s.person === "Cy")!;
    expect(await updateSuccessor(db, o.orgId, cy.id, { readiness: "ready_now", note: "Ready after the launch" })).toBe("ok");
    expect((await listRoles(db, o.orgId))[0].bench).toEqual({ readyNow: 2, readyLater: 0 });

    // Making a successor the holder takes them off the successor list.
    expect(await updateRole(db, o.orgId, made.id, { title: "Head of Sales", teamId: o.sales, holderPersonId: o.ben })).toEqual({ ok: true, id: made.id });
    role = await getRole(db, o.orgId, made.id);
    expect(role?.holder).toBe("Ben");
    expect(role?.successors.map((s) => s.person)).toEqual(["Cy"]);

    expect(await removeSuccessor(db, o.orgId, cy.id)).toBe(made.id);
    expect(await removeSuccessor(db, o.orgId, cy.id)).toBeNull();

    // Another organization can't touch any of it.
    const other = await setUp("crud-other");
    expect(await getRole(db, other.orgId, made.id)).toBeNull();
    expect(await updateRole(db, other.orgId, made.id, { title: "X", teamId: null, holderPersonId: null })).toEqual({ ok: false, reason: "not-found" });
    expect(await createRole(db, other.orgId, { title: "X", teamId: o.sales, holderPersonId: null })).toEqual({ ok: false, reason: "team" });
    expect(await createRole(db, other.orgId, { title: "X", teamId: null, holderPersonId: o.ana })).toEqual({ ok: false, reason: "holder" });
    expect(await addSuccessor(db, other.orgId, made.id, o.cy, { readiness: "ready_now", note: "" })).toBe("not-found");
    const ben = (await getRole(db, o.orgId, made.id))!.successors;
    expect(ben).toEqual([]);
    await addSuccessor(db, o.orgId, made.id, o.ana, { readiness: "ready_now", note: "" });
    const anaRow = (await getRole(db, o.orgId, made.id))!.successors[0];
    expect(await updateSuccessor(db, other.orgId, anaRow.id, { readiness: "three_plus_years", note: "" })).toBe("not-found");
    expect(await removeSuccessor(db, other.orgId, anaRow.id)).toBeNull();
    expect(await deleteRole(db, other.orgId, made.id)).toBe(false);
    expect((await getRole(db, o.orgId, made.id))?.successors.map((s) => s.readiness)).toEqual(["ready_now"]);
    expect(await deleteRole(db, o.orgId, made.id)).toBe(true);
    expect(await listRoles(db, o.orgId)).toEqual([]);
  });

  it("keeps roles when a person is removed, drops their successor entries, and puts both in their download", async () => {
    const o = await setUp("removal");
    const role = await createRole(db, o.orgId, { title: "COO", teamId: null, holderPersonId: o.ana });
    if (!role.ok) throw new Error();
    await addSuccessor(db, o.orgId, role.id, o.ben, { readiness: "one_to_two_years", note: "Needs finance exposure" });
    expect((await exportPerson(db, o.orgId, o.ana))?.succession).toEqual({ rolesHeld: ["COO"], successorFor: [] });
    expect((await exportPerson(db, o.orgId, o.ben))?.succession).toEqual({
      rolesHeld: [],
      successorFor: [{ role: "COO", readiness: "Ready in 1-2 years", note: "Needs finance exposure" }],
    });
    await removePerson(db, o.orgId, o.ana);
    await removePerson(db, o.orgId, o.ben);
    expect(await getRole(db, o.orgId, role.id)).toMatchObject({ title: "COO", holder: null, holderId: null, successors: [] });
  });

  it("shows managers only roles on their own teams, read-only, naming only their own people and never notes", async () => {
    const o = await setUp("managers");
    const sales = await createRole(db, o.orgId, { title: "Sales lead", teamId: o.sales, holderPersonId: o.ana });
    const ops = await createRole(db, o.orgId, { title: "Ops lead", teamId: o.ops, holderPersonId: null });
    const none = await createRole(db, o.orgId, { title: "CEO", teamId: null, holderPersonId: null });
    if (!sales.ok || !ops.ok || !none.ok) throw new Error();
    await addSuccessor(db, o.orgId, sales.id, o.ben, { readiness: "ready_now", note: "Private note on Ben" });
    await addSuccessor(db, o.orgId, sales.id, o.cy, { readiness: "three_plus_years", note: "Private note on Cy" });

    // Someone on no team counts as outside the manager's teams too.
    const dee = await addPerson(db, o.orgId, { name: "Dee", email: mail("dee-managers"), jobTitle: null, teamId: null });
    if (!dee.ok) throw new Error();
    await addSuccessor(db, o.orgId, sales.id, dee.id, { readiness: "ready_now", note: "" });

    const list = await listManagerRoles(db, o.orgId, o.managerId);
    expect(list.map((r) => [r.title, r.successors])).toEqual([["Sales lead", 3]]);
    expect(JSON.stringify(list)).not.toMatch(/readyNow|readyLater|ready_now|three_plus/);
    const seen = await getManagerRole(db, o.orgId, o.managerId, sales.id);
    expect(seen).toMatchObject({ title: "Sales lead", holder: "Ana", successors: [{ person: "Ben", team: "Sales", readiness: "ready_now" }], others: 2 });
    // No readiness split for the rest, so it can't be worked out by subtraction.
    expect(seen).not.toHaveProperty("bench");
    expect(JSON.stringify(seen)).not.toMatch(/Private note|"Cy"|"Dee"|three_plus/);

    // A manager of two teams sees their people on both by name.
    await db.insert(managerTeam).values({ userId: o.managerId, teamId: o.ops });
    expect((await getManagerRole(db, o.orgId, o.managerId, sales.id))?.successors.map((s) => s.person)).toEqual(["Ben", "Cy"]);
    expect((await getManagerRole(db, o.orgId, o.managerId, sales.id))?.others).toBe(1);
    await db.delete(managerTeam).where(eq(managerTeam.teamId, o.ops));
    expect(await getManagerRole(db, o.orgId, o.managerId, ops.id)).toBeNull();
    expect(await getManagerRole(db, o.orgId, o.managerId, none.id)).toBeNull();
    const other = await setUp("managers-other");
    expect(await getManagerRole(db, other.orgId, o.managerId, sales.id)).toBeNull();
    expect(await listManagerRoles(db, o.orgId, other.managerId)).toEqual([]);
  });

  it("gives the what-if page the whole plan for one organization, without notes", async () => {
    const o = await setUp("plan");
    const other = await setUp("plan-other");
    const role = await createRole(db, o.orgId, { title: "Sales lead", teamId: o.sales, holderPersonId: o.ana });
    if (!role.ok) throw new Error();
    await addSuccessor(db, o.orgId, role.id, o.cy, { readiness: "ready_now", note: "Private note on Cy" });
    expect(await getPlanRoles(db, o.orgId)).toEqual([
      {
        id: role.id,
        title: "Sales lead",
        team: "Sales",
        holder: { id: o.ana, label: "Ana", team: "Sales" },
        successors: [{ personId: o.cy, label: "Cy", team: "Ops", readiness: "ready_now" }],
      },
    ]);
    expect(await getPlanRoles(db, other.orgId)).toEqual([]);
  });

  it("shows codes, not names, in pseudonymous mode", async () => {
    const o = await setUp("codes");
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, o.orgId));
    const role = await createRole(db, o.orgId, { title: "Sales lead", teamId: o.sales, holderPersonId: o.ana });
    if (!role.ok) throw new Error();
    await addSuccessor(db, o.orgId, role.id, o.ben, { readiness: "ready_now", note: "" });
    const values = [
      await getRole(db, o.orgId, role.id),
      await listRoles(db, o.orgId),
      await getManagerRole(db, o.orgId, o.managerId, role.id),
      await candidates(db, o.orgId, role.id),
      await getPlanRoles(db, o.orgId),
    ];
    for (const value of values) {
      const text = JSON.stringify(value);
      expect(text).not.toMatch(/"Ana"|"Ben"|"Cy"/);
    }
    expect(JSON.stringify(await getRole(db, o.orgId, role.id))).toMatch(/"P-\d+"/);
  });
});
