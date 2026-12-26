/**
 * Bringing people in from a staff directory, against a real Postgres (skipped
 * without DATABASE_URL; runs in CI). The provider is faked; nothing calls out.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { directoryConnection, managerTeam, organization, person, team, user } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { disconnectDirectory, getConnection } from "./directory";
import { applyDirectory, type DirectoryChoices, reviewDirectory } from "./directory-people";
import { addPerson, exportPerson, getPerson, listPeople } from "./people";
import { setPseudonymous } from "./pseudonyms";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("directory people code", () => {
  it("never reads or writes survey tables", () => {
    for (const file of ["directory-people", "directory", "people-import"]) {
      const m = /import \{([^}]*)\} from "@\/db\/schema"/.exec(readFileSync(`src/lib/data/${file}.ts`, "utf8"));
      const tables = (m?.[1] ?? "").split(",").map((s) => s.trim());
      expect(tables.filter((t) => ["invite", "response", "answer", "draftAnswer", "assessment"].includes(t))).toEqual([]);
    }
  });
});

type MsUser = { id: string; displayName: string; mail: string | null; department: string | null; jobTitle: string | null; officeLocation?: string | null; accountEnabled: boolean; userType: string; manager?: { id: string } };

describe.skipIf(!hasDb)("directory people (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@dirpeople.test`;
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const others: string[] = [];

  const someone = (id: string, over: Partial<MsUser> = {}): MsUser => ({
    id,
    displayName: `Person ${id}`,
    mail: mail(id),
    department: "Wards",
    jobTitle: "Nurse",
    officeLocation: "Leeds",
    accountEnabled: true,
    userType: "Member",
    ...over,
  });
  /** Microsoft, answering with these people. */
  const directory = (people: MsUser[], over: { token?: Response; list?: number; refresh?: string } = {}) =>
    vi.fn<typeof fetch>(async (input) =>
      String(input).endsWith("/token")
        ? (over.token?.clone() ?? Response.json({ access_token: "access", refresh_token: over.refresh ?? "refresh-2", scope: "https://graph.microsoft.com/User.Read.All" }))
        : Response.json({ value: people }, { status: over.list ?? 200 }),
    );

  async function newOrg(departments: string[] | null = ["Wards"]) {
    const [{ id: orgId }] = await db.insert(organization).values({ name: "Directory people" }).returning();
    orgIds.push(orgId);
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(`owner-${orgIds.length}`), organizationId: orgId, organizationRole: "owner" });
    userIds[orgIds.length - 1] = owner;
    await db.insert(directoryConnection).values({
      orgId,
      provider: "microsoft",
      directoryOrgId: "contoso.onmicrosoft.com",
      refreshTokenEncrypted: encryptSecret("refresh-1"),
      connectedBy: owner,
      departments,
    });
    return { orgId, owner };
  }

  /** The organization and its owner. */
  const who = (orgId: string) => ({ orgId, userId: userIds[orgIds.indexOf(orgId)] });
  const NOTHING: Omit<DirectoryChoices, "fingerprint"> = { adds: false, changes: false, unclear: [], leavers: [], allLeavers: false, managerLinks: [] };
  const EVERYTHING = { ...NOTHING, adds: true, changes: true };

  async function review(orgId: string, people: MsUser[]) {
    const r = await reviewDirectory(db, orgId, undefined, directory(people));
    if (!r.ok) throw new Error(r.reason);
    if (!r.preview) throw new Error("no preview");
    return { ...r, preview: r.preview };
  }
  async function apply(orgId: string, people: MsUser[], choices: Partial<DirectoryChoices> = {}) {
    const { fingerprint } = await review(orgId, people);
    const r = await applyDirectory(db, who(orgId), { ...EVERYTHING, fingerprint: fingerprint!, ...choices }, directory(people));
    if (!r.ok) throw new Error(r.reason);
    return r.summary;
  }
  const people = (orgId: string) => db.select().from(person).where(eq(person.orgId, orgId)).orderBy(person.email);

  beforeEach(() => {
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_ID", "ms-id");
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_SECRET", "ms-secret");
    vi.stubEnv("DIRECTORY_MICROSOFT_TENANT_ID", "contoso.onmicrosoft.com");
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, [...userIds, ...others]));
    await client.end();
  });

  it("shows departments first, saves the choice, and previews without changing anyone", async () => {
    const { orgId } = await newOrg(null);
    const staff = [someone("a"), someone("b", { department: "Finance" })];
    const first = await reviewDirectory(db, orgId, undefined, directory(staff));
    expect(first).toMatchObject({ ok: true, chosen: null, preview: null, departments: [{ name: "Finance", people: 1 }, { name: "Wards", people: 1 }] });
    expect(JSON.stringify(first)).not.toContain("Person");

    const chosen = await reviewDirectory(db, orgId, ["wards", "Made up"], directory(staff));
    expect(chosen).toMatchObject({ ok: true, chosen: ["Wards"], preview: { adds: [{ name: "Person a", teamName: "Wards" }], newTeams: ["Wards"] } });
    // Nothing about anyone outside the chosen departments, and never the provider's ids.
    expect(JSON.stringify(chosen)).not.toMatch(/Person b|directoryId/);
    expect(await people(orgId)).toEqual([]);
    const [row] = await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, orgId));
    expect(row.departments).toEqual(["Wards"]);
    expect(await reviewDirectory(db, orgId, ["Made up"], directory(staff))).toMatchObject({ ok: false, reason: "none-chosen" });
  });

  it("adds people once: reading the same directory again changes nothing", async () => {
    const { orgId } = await newOrg();
    const staff = [someone("a"), someone("b", { jobTitle: "Matron" })];
    expect(await apply(orgId, staff)).toMatchObject({ added: 2, updated: 0, removed: 0, teamsCreated: 1 });
    const after = await people(orgId);
    expect(after.map((p) => [p.name, p.jobTitle, p.location, p.directoryId])).toEqual([
      ["Person a", "Nurse", "Leeds", "a"],
      ["Person b", "Matron", "Leeds", "b"],
    ]);
    const again = await review(orgId, staff);
    expect(again.preview).toMatchObject({ adds: [], unclear: [], changes: [], leavers: [], newTeams: [], unchanged: 2 });
    expect(await apply(orgId, staff)).toMatchObject({ added: 0, updated: 0, removed: 0, teamsCreated: 0 });
    expect(await people(orgId)).toEqual(after);
  });

  it("knows someone whose email changed, instead of adding them twice or saying they left", async () => {
    const { orgId } = await newOrg();
    await apply(orgId, [someone("a")]);
    const [before] = await people(orgId);
    const renamed = [someone("a", { displayName: "Person New", mail: mail("new") })];
    expect((await review(orgId, renamed)).preview).toMatchObject({ adds: [], leavers: [], changes: [{ label: "Person New", was: "Person a", fields: ["name", "email"] }] });
    expect(await apply(orgId, renamed)).toMatchObject({ added: 0, updated: 1 });
    expect(await people(orgId)).toEqual([{ ...before, name: "Person New", email: mail("new") }]);
  });

  it("links people already on the list by email, without calling it a change", async () => {
    const { orgId } = await newOrg();
    const added = await addPerson(db, orgId, { name: "Person a", email: mail("a"), teamId: null, jobTitle: "Nurse", location: "Leeds" } as Parameters<typeof addPerson>[2]);
    if (!added.ok) throw new Error();
    const staff = [someone("a", { department: null })];
    await db.update(directoryConnection).set({ departments: [""] }).where(eq(directoryConnection.orgId, orgId));
    expect((await review(orgId, staff)).preview).toMatchObject({ adds: [], changes: [], unchanged: 1 });
    await apply(orgId, staff, NOTHING);
    expect((await people(orgId))[0]).toMatchObject({ id: added.id, directoryId: "a" });
  });

  it("never mixes up two people when an email address is used again", async () => {
    const { orgId } = await newOrg();
    await apply(orgId, [someone("a"), someone("b")]);
    const before = await people(orgId);
    // A new starter has the leaver's address, and b now has a's.
    const reused = (await review(orgId, [someone("c", { mail: mail("a") })])).preview;
    expect(reused.adds).toEqual([]);
    expect(reused.problems).toEqual([{ who: "Person c", reason: expect.stringMatching(/different directory record/) }]);
    expect(await apply(orgId, [someone("a"), someone("b", { mail: mail("a") })])).toMatchObject({ added: 0, updated: 0 });
    expect(await people(orgId)).toEqual(before);
  });

  it("starts leavers unticked, says why each is listed, and removes only the ones chosen", async () => {
    const { orgId } = await newOrg();
    await apply(orgId, [someone("a"), someone("b"), someone("c"), someone("d")]);
    await addPerson(db, orgId, { name: "By hand", email: mail("hand"), teamId: null, jobTitle: null });
    const now = [someone("a"), someone("b", { accountEnabled: false }), someone("d", { department: "Finance" })];
    const { preview } = await review(orgId, now);
    expect(preview.leavers.map((l) => [l.label, l.reason])).toEqual([
      ["By hand", "unlinked"],
      ["Person b", "gone"],
      ["Person c", "gone"],
      ["Person d", "moved"],
    ]);
    expect(await apply(orgId, now)).toMatchObject({ removed: 0 });
    // The all-in-one choice is for pseudonymous mode only, and other organizations' ids do nothing.
    expect(await apply(orgId, now, { allLeavers: true })).toMatchObject({ removed: 0 });
    const kept = (await people(orgId)).find((p) => p.directoryId === "a")!;
    const b = preview.leavers.find((l) => l.label === "Person b")!;
    expect(await apply(orgId, now, { leavers: [b.id, kept.id, crypto.randomUUID()] })).toMatchObject({ removed: 1 });
    expect((await people(orgId)).map((p) => p.name)).toEqual(["Person a", "Person c", "Person d", "By hand"].sort((x, y) => (x === "By hand" ? 1 : y === "By hand" ? -1 : x.localeCompare(y))));
  });

  it("suggests managers and links only the ones chosen", async () => {
    const { orgId } = await newOrg();
    const sam = crypto.randomUUID();
    await db.insert(user).values({ id: sam, name: "", email: mail("sam"), organizationId: orgId, organizationRole: "manager" });
    others.push(sam);
    const staff = [someone("a", { manager: { id: "sam" } }), someone("b", { manager: { id: "kim" } }), someone("sam", { department: "Board" }), someone("kim", { department: "Board" })];
    const { preview } = await review(orgId, staff);
    expect(preview.managerLinks).toEqual([{ team: "Wards", manager: mail("sam") }]);
    expect(preview.managerNotes.join(" ")).toMatch(/1 manager/);
    // Someone in a department nobody chose is not named.
    expect(JSON.stringify(preview)).not.toContain(mail("kim"));
    expect(await apply(orgId, staff)).toMatchObject({ added: 2, managersLinked: 0 });
    expect(await db.select().from(managerTeam).where(eq(managerTeam.userId, sam))).toEqual([]);
    expect(await apply(orgId, staff, { managerLinks: [{ team: "Wards", manager: mail("sam") }, { team: "Wards", manager: mail("kim") }] })).toMatchObject({ managersLinked: 1 });
    expect(await db.select().from(managerTeam).where(eq(managerTeam.userId, sam))).toHaveLength(1);
  });

  it("doesn't change the email of someone who signs in as a manager with it", async () => {
    // Their own 360 is found by that email, and left out of the figures they see.
    const { orgId } = await newOrg();
    await apply(orgId, [someone("boss")]);
    const boss = crypto.randomUUID();
    await db.insert(user).values({ id: boss, name: "", email: mail("boss").toUpperCase(), organizationId: orgId, organizationRole: "manager" });
    others.push(boss);
    const renamed = [someone("boss", { mail: mail("boss.new"), jobTitle: "Matron" })];
    const { preview } = await review(orgId, renamed);
    expect(preview.changes).toEqual([]);
    expect(preview.problems).toEqual([{ who: "Person boss", reason: expect.stringMatching(/sign in as a manager/) }]);
    await apply(orgId, renamed);
    expect((await people(orgId))[0].email).toBe(mail("boss"));
  });

  it("adds an unclear entry only when it is chosen", async () => {
    const { orgId } = await newOrg();
    const staff = [someone("a"), someone("room", { displayName: "Board room", jobTitle: null })];
    const { preview } = await review(orgId, staff);
    expect(preview.adds.map((a) => a.name)).toEqual(["Person a"]);
    expect(preview.unclear).toEqual([{ email: mail("room"), name: "Board room", teamName: "Wards" }]);
    expect(await apply(orgId, staff)).toMatchObject({ added: 1 });
    expect(await apply(orgId, staff, { unclear: [mail("room")] })).toMatchObject({ added: 1 });
  });

  it("applies nothing that wasn't on the preview", async () => {
    const { orgId } = await newOrg();
    const { fingerprint } = await review(orgId, [someone("a")]);
    const later = directory([someone("a"), someone("b")]);
    expect(await applyDirectory(db, who(orgId), { ...EVERYTHING, fingerprint: fingerprint! }, later)).toEqual({ ok: false, reason: "changed" });
    // The list changing counts too.
    await addPerson(db, orgId, { name: "Person a", email: mail("a"), teamId: null, jobTitle: null });
    expect(await applyDirectory(db, who(orgId), { ...EVERYTHING, fingerprint: fingerprint! }, directory([someone("a")]))).toEqual({ ok: false, reason: "changed" });
    expect((await people(orgId)).map((p) => p.jobTitle)).toEqual([null]);
  });

  it("leaves adds or changes out when they are unticked", async () => {
    const { orgId } = await newOrg();
    await apply(orgId, [someone("a")]);
    const now = [someone("a", { jobTitle: "Matron", department: "wards" }), someone("b")];
    expect(await apply(orgId, now, { adds: false })).toMatchObject({ added: 0, updated: 1 });
    expect(await apply(orgId, now, { changes: false })).toMatchObject({ added: 1, updated: 0 });
  });

  it("keeps the import's rules in pseudonymous mode", async () => {
    const { orgId, owner } = await newOrg();
    const staff = [someone("a"), someone("b"), someone("c")];
    await apply(orgId, staff);
    await setPseudonymous(db, orgId, owner, true);
    const codes = (await people(orgId)).map((p) => p.code);
    await db.update(person).set({ location: "York" }).where(and(eq(person.orgId, orgId), eq(person.directoryId, "a")));

    const now = [someone("a"), someone("b", { jobTitle: "Matron", department: "Wards" })];
    const { preview } = await review(orgId, now);
    // Which codes are missing would show who left, so only the number is given; no code sits beside a name.
    expect(preview.leavers).toEqual([]);
    expect(preview.leaverCounts).toEqual({ gone: 1, moved: 0, unlinked: 0 });
    expect(codes.some((c) => JSON.stringify(preview).includes(c))).toBe(false);
    // A location that differs is never pointed out, but is written.
    expect(preview.changes).toEqual([{ label: "Person b", was: null, fields: ["jobTitle"] }]);
    expect(preview.quietLocations).toBe(true);
    await apply(orgId, now, NOTHING);
    expect((await people(orgId))[0].location).toBe("York");
    expect(await apply(orgId, now)).toMatchObject({ updated: 1, removed: 0 });
    expect((await people(orgId)).map((p) => p.location)).toEqual(["Leeds", "Leeds", "Leeds"]);
    expect((await review(orgId, now)).preview.changes).toEqual([]);

    // One by one isn't possible without names; the single box removes only those who have left the directory.
    const c = (await people(orgId)).find((p) => p.directoryId === "c")!;
    await addPerson(db, orgId, { name: "By hand", email: mail("hand2"), teamId: null, jobTitle: null });
    expect(await apply(orgId, now, { leavers: [c.id] })).toMatchObject({ removed: 0 });
    expect(await apply(orgId, now, { allLeavers: true })).toMatchObject({ removed: 1 });
    expect((await people(orgId)).map((p) => p.name)).toEqual(["Person a", "Person b", "By hand"]);
  });

  it("applies nothing in pseudonymous mode when different people have left, even if as many", async () => {
    const { orgId, owner } = await newOrg();
    await apply(orgId, [someone("a"), someone("b"), someone("c")]);
    await setPseudonymous(db, orgId, owner, true);
    const { fingerprint } = await review(orgId, [someone("c"), someone("a", { department: "Finance" })]);
    const swapped = directory([someone("c"), someone("b", { department: "Finance" })]);
    expect(await applyDirectory(db, who(orgId), { ...EVERYTHING, allLeavers: true, fingerprint: fingerprint! }, swapped)).toEqual({ ok: false, reason: "changed" });
    expect(await people(orgId)).toHaveLength(3);
  });

  it("stops when the person applying stopped being an owner while the directory was read", async () => {
    const { orgId, owner } = await newOrg();
    const { fingerprint } = await review(orgId, [someone("a")]);
    await db.update(user).set({ organizationRole: "practitioner" }).where(eq(user.id, owner));
    expect(await applyDirectory(db, who(orgId), { ...EVERYTHING, fingerprint: fingerprint! }, directory([someone("a")]))).toEqual({ ok: false, reason: "not-owner" });
    expect(await people(orgId)).toEqual([]);
  });

  it("keeps the directory's ids out of the people list, the API and the person download", async () => {
    const { orgId } = await newOrg();
    await apply(orgId, [someone("secret-directory-id", { mail: mail("a"), displayName: "Person a" })]);
    const [{ id }] = await people(orgId);
    const out = JSON.stringify([await listPeople(db, orgId), await getPerson(db, orgId, id), await exportPerson(db, orgId, id)]);
    expect(out).toContain("Person a");
    expect(out).not.toContain("secret-directory-id");
    // Their own download still says that they are matched to one.
    expect((await exportPerson(db, orgId, id))?.person.matchedToStaffDirectory).toBe(true);
    // Any new file that names the column has to be looked at.
    const naming = execSync("grep -rlE 'directoryId|directory_id' src --include=*.ts --include=*.tsx", { encoding: "utf8" }).trim().split("\n").filter((f) => !f.includes(".test."));
    expect(naming.sort()).toEqual(["src/db/schema.ts", "src/lib/data/directory-demo.ts", "src/lib/data/directory-people.ts", "src/lib/data/directory.ts", "src/lib/data/people-import.ts", "src/lib/data/people.ts", "src/lib/directory/demo.ts", "src/lib/directory/read.ts", "src/lib/directory/rows.ts"]);
  });

  it("asks for fewer departments past 20,000 people, and doesn't save that choice", async () => {
    const { orgId } = await newOrg(null);
    const many = Array.from({ length: 20_001 }, (_, i) => someone(`m${i}`));
    const r = await reviewDirectory(db, orgId, ["Wards"], directory(many));
    expect(r).toMatchObject({ ok: false, reason: "too-many", people: 20_001, departments: [{ name: "Wards", people: 20_001 }] });
    expect((await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, orgId)))[0].departments).toBeNull();
  });

  it("changes nothing after a partial or failed read", async () => {
    const { orgId } = await newOrg();
    await apply(orgId, [someone("a")]);
    const { fingerprint } = await review(orgId, [someone("a"), someone("b")]);
    const half = vi.fn<typeof fetch>(async (input) =>
      String(input).endsWith("/token")
        ? Response.json({ access_token: "access", scope: "https://graph.microsoft.com/User.Read.All" })
        : String(input).includes("skiptoken")
          ? Response.json({}, { status: 500 })
          : Response.json({ value: [someone("b")], "@odata.nextLink": "https://graph.microsoft.com/v1.0/users?$skiptoken=x" }),
    );
    expect(await reviewDirectory(db, orgId, undefined, half)).toMatchObject({ ok: false, reason: "failed" });
    expect(await applyDirectory(db, who(orgId), { ...EVERYTHING, allLeavers: true, fingerprint: fingerprint! }, half)).toEqual({ ok: false, reason: "failed" });
    expect((await people(orgId)).map((p) => p.name)).toEqual(["Person a"]);
  });

  it("stores the replaced key, and marks a connection whose access has ended", async () => {
    const { orgId } = await newOrg();
    const key = async () => decryptSecret((await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, orgId)))[0].refreshTokenEncrypted);
    await reviewDirectory(db, orgId, undefined, directory([someone("a")], { refresh: "refresh-9" }));
    expect(await key()).toBe("refresh-9");
    // A passing problem doesn't ask anyone to reconnect.
    await reviewDirectory(db, orgId, undefined, directory([], { token: Response.json({}, { status: 503 }) }));
    expect((await getConnection(db, orgId))?.status).toBe("connected");
    const ended = directory([], { token: Response.json({ error: "invalid_grant" }, { status: 400 }) });
    expect(await reviewDirectory(db, orgId, undefined, ended)).toMatchObject({ ok: false, reason: "ended" });
    expect((await getConnection(db, orgId))?.status).toBe("needs_reconnect");
    // Once ended, it isn't tried again until someone reconnects.
    ended.mockClear();
    expect(await reviewDirectory(db, orgId, undefined, ended)).toMatchObject({ ok: false, reason: "ended" });
    expect(ended).not.toHaveBeenCalled();
  });

  it("does nothing without a connection, or when it is disconnected while reading", async () => {
    const { orgId } = await newOrg();
    const { fingerprint } = await review(orgId, [someone("a")]);
    const good = directory([someone("a")]);
    const racing = vi.fn<typeof fetch>(async (input, init) => {
      if (!String(input).endsWith("/token")) await disconnectDirectory(db, orgId, good);
      return good(input, init);
    });
    expect(await applyDirectory(db, who(orgId), { ...EVERYTHING, fingerprint: fingerprint! }, racing)).toEqual({ ok: false, reason: "not-connected" });
    expect(await people(orgId)).toEqual([]);
    expect(await reviewDirectory(db, orgId, undefined, good)).toMatchObject({ ok: false, reason: "not-connected" });
  });

  it("forgets the directory ids on disconnect and keeps the people", async () => {
    const { orgId } = await newOrg();
    const other = await newOrg();
    await apply(orgId, [someone("a")]);
    await apply(other.orgId, [someone("a")]);
    await disconnectDirectory(db, orgId);
    expect((await people(orgId)).map((p) => [p.name, p.directoryId])).toEqual([["Person a", null]]);
    expect((await people(other.orgId)).map((p) => p.directoryId)).toEqual(["a"]);
    expect(await db.select().from(team).where(eq(team.orgId, orgId))).toHaveLength(1);
  });
});
