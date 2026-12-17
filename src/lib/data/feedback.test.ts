/**
 * 360 setup against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI): starting a 360, raters in groups, the person's suggestions and
 * link, and the line between raters and the person.
 */
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, invite, organization, raterSuggestion, response, template, user } from "@/db/schema";
import { hashToken } from "@/lib/invites/token";
import { changeAssessmentStatus } from "./assessments";
import { createAssessment, listTemplates } from "./builder";
import {
  addRaters,
  decideSuggestion,
  get360,
  getSelfRating,
  getSubjectPage,
  issueSubjectLink,
  list360s,
  list360Templates,
  listPendingSuggestions,
  personalizeSections,
  raterView,
  saveSelfRating,
  selfSections,
  start360,
  suggestRater,
} from "./feedback";
import { addInvites, getInviteCounts } from "./invites";
import { getResults } from "./results";
import { getSurveySections } from "./survey";
import { createOrganizationForUser } from "./organizations";
import { addPerson, removePerson } from "./people";
import { setPseudonymous } from "./pseudonyms";

const hasDb = Boolean(process.env.DATABASE_URL);
const schemaImports = (file: string) => {
  const m = /import \{([^}]*)\} from "@\/db\/schema"/.exec(readFileSync(file, "utf8"));
  return (m?.[1] ?? "").split(",").map((s) => s.replace(/^type\s+/, "").trim()).filter(Boolean);
};

describe("360 code keeps raters apart from the person and from answers", () => {
  it("the 360 setup code never reads responses, answers or drafts", () => {
    expect(schemaImports("src/lib/data/feedback.ts").filter((t) => ["response", "answer", "draftAnswer"].includes(t))).toEqual([]);
  });
  it("the invite code never reads the people list", () => {
    expect(schemaImports("src/lib/data/invites.ts").filter((t) => ["person", "team"].includes(t))).toEqual([]);
  });
  it("no query in the 360 code joins invites to the person", () => {
    const src = readFileSync("src/lib/data/feedback.ts", "utf8");
    // Each query is a db.select ... chain up to its semicolon; none that reads invite may also join person.
    const queries = src.split(/\bdb\s*\.\s*select/).slice(1).map((q) => q.split(";")[0]);
    expect(queries.length).toBeGreaterThan(3);
    for (const query of queries) {
      if (/\.from\(invite\)|join\(invite/.test(query)) expect(query).not.toMatch(/person/);
    }
  });
});

describe.skipIf(!hasDb)("360 setup (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@feedback.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  async function setUp(name: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(name) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${name}`);
    orgIds.push(orgId);
    const kim = await addPerson(db, orgId, { name: "Kim Lee", email: mail("kim"), jobTitle: null, teamId: null });
    if (!kim.ok) throw new Error(kim.reason);
    const set = (await list360Templates(db, orgId)).find((t) => t.name === "Leadership 360")!;
    return { owner, orgId, kimId: kim.id, setId: set.id };
  }

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("offers only 360 sets (and the organization's own) for a 360, and keeps them out of team surveys", async () => {
    const { orgId } = await setUp("t");
    const sets = await list360Templates(db, orgId);
    expect(sets.map((s) => s.name)).toEqual(["Leadership 360"]);
    const all = await listTemplates(db, orgId);
    expect(all.find((t) => t.name === "Leadership 360")?.audience).toBe("360");
    // A bundled 360 set can't start a team survey, and a bundled team survey can't start a 360.
    expect(await createAssessment(db, orgId, sets[0].id, "Wrong")).toBeNull();
    const pulse = all.find((t) => t.audience === "team")!;
    const { kimId } = await setUp("t2");
    expect(await start360(db, orgId, { personId: kimId, templateId: pulse.id })).toEqual({ ok: false, reason: "no-person" });
  });

  it("starts a 360 for someone on the list, named by code in pseudonymous mode", async () => {
    const { owner, orgId, kimId, setId } = await setUp("s");
    const other = await setUp("s-other");
    expect(await start360(db, orgId, { personId: other.kimId, templateId: setId })).toEqual({ ok: false, reason: "no-person" });
    const started = await start360(db, orgId, { personId: kimId, templateId: setId });
    if (!started.ok) throw new Error(started.reason);
    const [a] = await db.select().from(assessment).where(eq(assessment.id, started.id));
    expect(a).toMatchObject({ kind: "feedback_360", subjectPersonId: kimId, status: "draft", name: expect.stringMatching(/^360 feedback P-\d{4}$/) });
    expect(await list360s(db, orgId)).toEqual([expect.objectContaining({ id: started.id, person: "Kim Lee", raters: 0 })]);
    await setPseudonymous(db, orgId, owner, true);
    const second = await start360(db, orgId, { personId: kimId, templateId: setId });
    if (!second.ok) throw new Error();
    const [b] = await db.select({ name: assessment.name }).from(assessment).where(eq(assessment.id, second.id));
    expect(b.name).toBe(a.name);
    expect(JSON.stringify(await list360s(db, orgId))).not.toContain("Kim");
    // Removing the person removes their 360s.
    expect(await removePerson(db, orgId, kimId)).toBe("Kim Lee");
    expect(await db.select().from(assessment).where(inArray(assessment.id, [started.id, second.id]))).toEqual([]);
  });

  it("adds raters in groups once each, never the person, and plain invites can't bypass that", async () => {
    const { orgId, kimId, setId } = await setUp("r");
    const started = await start360(db, orgId, { personId: kimId, templateId: setId });
    if (!started.ok) throw new Error();
    const id = started.id;
    const result = await addRaters(db, orgId, id, [
      { email: mail("sam"), group: "Manager", line: 1 },
      { email: mail("pat"), group: "peers", line: 2 },
      { email: mail("kim").replace("@", "+360@"), group: "Peer", line: 3 },
      { email: mail("ash"), group: "Sales", line: 4 },
      { email: mail("jo"), group: null, line: 5 },
      { email: mail("lee"), group: "Direct report", line: 6 },
    ]);
    expect(result).toEqual({
      ok: true,
      added: 3,
      alreadyInvited: [],
      refused: [
        { email: mail("kim").replace("@", "+360@"), reason: "subject" },
        { email: mail("ash"), reason: "group" },
        { email: mail("jo"), reason: "group" },
      ],
    });
    expect(await addRaters(db, orgId, id, [{ email: mail("pat"), group: "Other", line: 1 }])).toMatchObject({ added: 0, alreadyInvited: [mail("pat")] });
    expect(await addInvites(db, orgId, id, [{ email: mail("x"), group: "peer", line: 1 }])).toEqual({ ok: false, reason: "not-found" });
    expect((await db.select({ group: invite.groupTag }).from(invite).where(eq(invite.assessmentId, id))).map((r) => r.group).sort()).toEqual([
      "direct_report",
      "manager",
      "peer",
    ]);
    expect((await get360(db, orgId, id))?.groups).toEqual({ manager: 1, peer: 1, direct_report: 1, other: 0 });
  });

  it("gives the person their own page to suggest raters, which shows only their suggestions", async () => {
    const { orgId, kimId, setId } = await setUp("p");
    const started = await start360(db, orgId, { personId: kimId, templateId: setId });
    if (!started.ok) throw new Error();
    const id = started.id;
    await addRaters(db, orgId, id, [{ email: mail("sam"), group: "manager", line: 1 }]);
    const link = await issueSubjectLink(db, orgId, id);
    if (!link.ok) throw new Error();
    expect(link).toMatchObject({ email: mail("kim"), name: "Kim Lee" });
    const [stored] = await db.select({ hash: assessment.subjectLinkHash }).from(assessment).where(eq(assessment.id, id));
    expect(stored.hash).toBe(hashToken(link.token));

    expect(await suggestRater(db, link.token, { email: mail("sam"), group: "manager" })).toBe("ok");
    expect(await suggestRater(db, link.token, { email: mail("pat"), group: "peer" })).toBe("ok");
    expect(await suggestRater(db, link.token, { email: mail("kim"), group: "peer" })).toBe("self");
    expect(await suggestRater(db, link.token, { email: mail("kim").replace("@", "+me@").toUpperCase(), group: "peer" })).toBe("self");
    expect(await suggestRater(db, "x".repeat(43), { email: mail("q"), group: "peer" })).toBe("invalid");
    const page = await getSubjectPage(db, link.token);
    expect(page).toMatchObject({ state: "ok", personName: "Kim Lee", suggestions: [{ email: mail("sam"), group: "manager" }, { email: mail("pat"), group: "peer" }] });
    // Invited raters never show on the person's page.
    expect(JSON.stringify(page)).not.toContain("invite");

    const pending = await listPendingSuggestions(db, orgId, id);
    expect(pending.map((p) => p.email)).toEqual([mail("sam"), mail("pat")]);
    // Neither is on the people list, so both are flagged for a closer look.
    expect(pending.map((p) => p.known)).toEqual([false, false]);
    const other = await setUp("p-other");
    expect(await decideSuggestion(db, other.orgId, id, pending[1].id, true)).toEqual({ ok: false, reason: "not-found" });
    expect(await decideSuggestion(db, orgId, id, pending[1].id, true)).toEqual({ ok: true, added: true });
    expect(await decideSuggestion(db, orgId, id, pending[0].id, true)).toEqual({ ok: true, added: false });
    expect(await listPendingSuggestions(db, orgId, id)).toEqual([]);
    expect((await get360(db, orgId, id))?.groups).toEqual({ manager: 1, peer: 1, direct_report: 0, other: 0 });

    // A new link replaces the old one; closing deletes the suggestions.
    const again = await issueSubjectLink(db, orgId, id);
    if (!again.ok) throw new Error();
    expect(await getSubjectPage(db, link.token)).toEqual({ state: "invalid" });
    expect(await changeAssessmentStatus(db, orgId, id, "open")).toBe("ok");
    await changeAssessmentStatus(db, orgId, id, "close");
    expect(await db.select().from(raterSuggestion).where(eq(raterSuggestion.assessmentId, id))).toEqual([]);
    expect(await suggestRater(db, again.token, { email: mail("new"), group: "peer" })).toBe("closed");
    expect(await issueSubjectLink(db, orgId, id)).toEqual({ ok: false, reason: "closed" });
    void template;
  });

  it("lets the person rate themselves, kept apart from raters' answers, and keeps 360s out of survey results", async () => {
    const { orgId, kimId, setId } = await setUp("self");
    const started = await start360(db, orgId, { personId: kimId, templateId: setId });
    if (!started.ok) throw new Error();
    const id = started.id;
    const link = await issueSubjectLink(db, orgId, id);
    if (!link.ok) throw new Error();

    // Raters see the first name in every statement; the person rates only the rating statements.
    expect(await raterView(db, id)).toEqual({ firstName: "Kim" });
    const all = await getSurveySections(db, id);
    expect(JSON.stringify(all)).toContain("{name}");
    const personal = personalizeSections(all, "Kim");
    expect(JSON.stringify(personal)).not.toContain("{name}");
    const mine = await selfSections(db, id, "Kim Lee");
    const items = mine.flatMap((sec) => sec.items);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.type === "rating")).toBe(true);
    expect(items.length).toBeLessThan(all.flatMap((sec) => sec.items).length);

    // Not before the 360 opens.
    expect(await saveSelfRating(db, link.token, {}, false)).toEqual({ ok: false, reason: "invalid" });
    expect(await changeAssessmentStatus(db, orgId, id, "open")).toBe("ok");

    const first = { [items[0].id]: { rating: 4 }, [items[1].id]: { dontKnow: true } };
    expect(await saveSelfRating(db, link.token, first, false)).toEqual({ ok: true });
    expect(await getSelfRating(db, id)).toEqual({ [items[0].id]: { rating: 4, dontKnow: false }, [items[1].id]: { rating: null, dontKnow: true } });
    const missing = await saveSelfRating(db, link.token, first, true);
    expect(missing).toMatchObject({ ok: false, reason: "missing" });
    expect((await getSubjectPage(db, link.token)) as { selfRatedAt: Date | null }).toMatchObject({ selfRatedAt: null });

    const full = Object.fromEntries(items.map((i) => [i.id, { rating: 2 }]));
    expect(await saveSelfRating(db, link.token, full, true)).toEqual({ ok: true });
    expect(Object.keys(await getSelfRating(db, id))).toHaveLength(items.length);
    expect((await getSubjectPage(db, link.token)) as { selfRatedAt: Date | null }).toMatchObject({ selfRatedAt: expect.any(Date) });
    // Changeable until close, and never stored as a response.
    expect(await saveSelfRating(db, link.token, { ...full, [items[0].id]: { rating: 5 } }, true)).toEqual({ ok: true });
    expect((await getSelfRating(db, id))[items[0].id]).toEqual({ rating: 5, dontKnow: false });
    expect(await db.select().from(response).where(eq(response.assessmentId, id))).toEqual([]);
    expect(await getInviteCounts(db, orgId, id)).toMatchObject({ responses: 0 });

    // Survey readers never show a 360.
    expect(await getResults(db, orgId, id)).toEqual({ state: "not-found" });

    await changeAssessmentStatus(db, orgId, id, "close");
    expect(await saveSelfRating(db, link.token, full, true)).toEqual({ ok: false, reason: "closed" });
    expect(await saveSelfRating(db, "y".repeat(43), full, false)).toEqual({ ok: false, reason: "invalid" });
  });
});
