/**
 * Role profiles and career paths: about roles, never people; organizations are
 * kept apart; an edit can't undo someone else's. Database tests skip without
 * DATABASE_URL.
 */
import { readdirSync, readFileSync } from "node:fs";
import { getTableColumns, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { organization, rolePathStep, roleProfile, roleProfileCompetency, user } from "@/db/schema";
import { EXAMPLE_PROFILES } from "@/lib/roles/examples";
import { type ProfileInput, ROLE_LIMITS } from "@/lib/roles/profiles";
import { createOrganizationForUser } from "./organizations";
import { addExampleRoles, addPathStep, createRoleProfile, deleteRoleProfile, findRoleByTitle, getRoleProfile, importRoles, listRoleProfiles, planRoleImport, removePathStep, rolesForFile, roleSuggestions, updateRoleProfile } from "./role-profiles";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("role profile code", () => {
  it("holds nothing about people and reads nothing about them", () => {
    const columns = [roleProfile, roleProfileCompetency, rolePathStep].flatMap((t) => Object.keys(getTableColumns(t)));
    expect(columns.filter((c) => /person|holder|user|email/i.test(c))).toEqual([]);
    const src = readFileSync("src/lib/data/role-profiles.ts", "utf8");
    const imports = src.match(/import \{([^}]*)\} from "@\/db\/schema"/)![1].split(",").map((s) => s.trim());
    expect(imports.sort()).toEqual(["organization", "rolePathStep", "roleProfile", "roleProfileCompetency", "template"]);
  });

  it("is not used by any manager, person, leader or API page", () => {
    for (const dir of ["src/app/manager", "src/app/p", "src/app/i", "src/app/r", "src/app/f", "src/app/s", "src/app/code", "src/app/calendar", "src/app/api", "src/lib/api"]) {
      for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f))) {
        expect(readFileSync(`${dir}/${file}`, "utf8"), `${dir}/${file}`).not.toMatch(/role-profiles|roleProfile/);
      }
    }
  });
});

describe.skipIf(!hasDb)("role profiles (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function newOrg() {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email: `${id}@roles.test` });
    userIds.push(id);
    const orgId = await createOrganizationForUser(db, id, "Roles org");
    orgIds.push(orgId);
    return orgId;
  }
  const profile = (title: string, over: Partial<ProfileInput> = {}): ProfileInput => ({
    title,
    family: "Ops",
    summary: "",
    competencies: [
      { name: "Planning", level: 3, looksLike: "Plans" },
      { name: "Coaching", level: 1, looksLike: "" },
    ],
    ...over,
  });
  async function add(orgId: string, title: string, over?: Partial<ProfileInput>) {
    const r = await createRoleProfile(db, orgId, profile(title, over));
    if (!r.ok) throw new Error(r.reason);
    return r.id;
  }

  it("adds, edits and deletes roles, in one organization only", async () => {
    const [a, b] = [await newOrg(), await newOrg()];
    const lead = await add(a, "Team lead");
    expect(await createRoleProfile(db, a, profile("TEAM LEAD"))).toEqual({ ok: false, reason: "title-taken" });
    await add(b, "Team lead");
    expect((await findRoleByTitle(db, a, " team  LEAD "))?.id).toBe(lead);
    expect(await findRoleByTitle(db, a, "Team")).toBeNull();
    const before = (await getRoleProfile(db, a, lead))!;
    expect(before).toMatchObject({ title: "Team lead", family: "Ops", next: [], from: [] });
    expect(before.competencies.map((c) => c.name)).toEqual(["Planning", "Coaching"]);

    expect(await getRoleProfile(db, b, lead)).toBeNull();
    expect(await updateRoleProfile(db, b, lead, profile("X"), before.version)).toEqual({ ok: false, reason: "not-found" });
    expect(await deleteRoleProfile(db, b, lead)).toBe(false);

    // Reordered and changed; its own title is no clash.
    const edit = profile("Team Lead", { competencies: [{ name: "coaching", level: 4, looksLike: "Coaches" }, { name: "Planning", level: 5, looksLike: "" }] });
    expect(await updateRoleProfile(db, a, lead, edit, before.version)).toEqual({ ok: true, id: lead });
    expect((await getRoleProfile(db, a, lead))?.competencies).toEqual(edit.competencies);
    // Someone still on the old version can't undo it.
    expect(await updateRoleProfile(db, a, lead, profile("Old"), before.version)).toEqual({ ok: false, reason: "changed" });
    const other = await add(a, "Manager");
    const v = (await getRoleProfile(db, a, other))!.version;
    expect(await updateRoleProfile(db, a, other, profile("team lead"), v)).toEqual({ ok: false, reason: "title-taken" });
    expect(await deleteRoleProfile(db, a, lead)).toBe(true);
    expect((await listRoleProfiles(db, a)).map((r) => r.title)).toEqual(["Manager"]);
  });

  it("keeps career paths inside one organization, and takes a deleted role out of them", async () => {
    const [a, b] = [await newOrg(), await newOrg()];
    const [one, two, three] = [await add(a, "One"), await add(a, "Two"), await add(a, "Three")];
    const theirs = await add(b, "Theirs");
    expect(await addPathStep(db, a, one, two)).toBe("ok");
    expect(await addPathStep(db, a, one, two)).toBe("duplicate");
    expect(await addPathStep(db, a, one, one)).toBe("same");
    expect(await addPathStep(db, a, one, theirs)).toBe("not-found");
    expect(await addPathStep(db, b, one, three)).toBe("not-found");
    // Moving back is a real path too.
    expect(await addPathStep(db, a, two, one)).toBe("ok");
    expect(await addPathStep(db, a, two, three)).toBe("ok");
    expect(await getRoleProfile(db, a, two)).toMatchObject({ next: [{ title: "One" }, { title: "Three" }], from: [{ title: "One" }] });
    expect(await removePathStep(db, b, one, two)).toBe(false);
    expect(await removePathStep(db, a, one, two)).toBe(true);
    expect(await removePathStep(db, a, one, two)).toBe(false);
    await deleteRoleProfile(db, a, three);
    expect((await listRoleProfiles(db, a)).map((r) => [r.title, r.competencies, r.next.map((n) => n.title)])).toEqual([["One", 2, []], ["Two", 2, ["One"]]]);
  });

  it("limits how many next roles one role has", async () => {
    const a = await newOrg();
    const from = await add(a, "From");
    for (let n = 0; n < ROLE_LIMITS.next; n++) expect(await addPathStep(db, a, from, await add(a, `To ${n}`))).toBe("ok");
    expect(await addPathStep(db, a, from, await add(a, "One more"))).toBe("too-many");
  });

  it("adds the examples once, only to an empty list", async () => {
    const a = await newOrg();
    expect((await Promise.all([addExampleRoles(db, a), addExampleRoles(db, a)])).sort()).toEqual(["not-empty", "ok"]);
    const roles = await listRoleProfiles(db, a);
    expect(roles.map((r) => r.title)).toEqual(EXAMPLE_PROFILES.map((p) => p.title).sort());
    for (const p of EXAMPLE_PROFILES) expect(roles.find((r) => r.title === p.title)?.next.map((n) => n.title)).toEqual([...p.next].sort());
  });

  it("imports new roles with their paths, leaves existing ones alone, and gives them back for a file", async () => {
    const [a, b] = [await newOrg(), await newOrg()];
    const lead = await add(a, "Team lead");
    await add(b, "Only in B");
    const roles = [
      { ...profile("TEAM LEAD", { summary: "Changed" }), next: ["Manager"] },
      { ...profile("Member"), next: ["team lead", "Manager", "Only in B", "member"] },
      { ...profile("Manager"), next: [] },
    ];
    const plan = { add: ["Member", "Manager"], existing: ["TEAM LEAD"], unknownNext: ["Only in B"] };
    expect(await planRoleImport(db, a, roles)).toEqual(plan);
    expect(await listRoleProfiles(db, a)).toHaveLength(1);
    expect(await importRoles(db, a, roles)).toEqual(plan);
    expect(await getRoleProfile(db, a, lead)).toMatchObject({ title: "Team lead", summary: "", next: [], from: [{ title: "Member" }] });
    expect(await rolesForFile(db, a)).toEqual([
      { ...profile("Manager"), next: [] },
      { ...profile("Member"), next: ["Manager", "Team lead"] },
      { ...profile("Team lead"), next: [] },
    ]);
    // A second time adds nothing.
    expect((await importRoles(db, a, roles))?.add).toEqual([]);
    expect((await listRoleProfiles(db, b)).map((r) => r.title)).toEqual(["Only in B"]);
    const many = Array.from({ length: ROLE_LIMITS.profiles }, (_, n) => ({ ...profile(`R${n}`), next: [] }));
    expect(await planRoleImport(db, a, many)).toBeNull();
    expect(await importRoles(db, a, many)).toBeNull();
    expect(await listRoleProfiles(db, a)).toHaveLength(3);
    // The most a file can hold goes in at once.
    const full = many.map((r) => ({ ...r, competencies: Array.from({ length: ROLE_LIMITS.competencies }, (_, n) => ({ name: `C${n}`, level: 1, looksLike: "" })) }));
    const c = await newOrg();
    expect((await importRoles(db, c, full))?.add).toHaveLength(ROLE_LIMITS.profiles);
  });

  it("suggests competency names already in use, once each, and only this organization's", async () => {
    const [a, b] = [await newOrg(), await newOrg()];
    await add(a, "One", { competencies: [{ name: "Our own skill", level: 1, looksLike: "" }] });
    await add(a, "Two", { family: "Sales", competencies: [{ name: "our own skill", level: 1, looksLike: "" }] });
    const s = await roleSuggestions(db, a);
    expect(s.families).toEqual(["Ops", "Sales"]);
    expect(s.competencies.filter((c) => /our own skill/i.test(c))).toHaveLength(1);
    expect((await roleSuggestions(db, b)).competencies.join()).not.toMatch(/our own skill/i);
  });
});
