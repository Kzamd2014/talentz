/**
 * The open API against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI). Calls the route handlers directly.
 */
import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { activity, answer, apiKey, assessment, invite, item, organization, response, team, user } from "@/db/schema";
import { GET as getAssessments } from "@/app/api/v1/assessments/route";
import { GET as getResultsRoute } from "@/app/api/v1/assessments/[id]/results/route";
import { DELETE as deletePerson, GET as getPersonRoute, PATCH as patchPerson } from "@/app/api/v1/people/[id]/route";
import { GET as getPeople, POST as postPerson } from "@/app/api/v1/people/route";
import { GET as getTeams, POST as postTeam } from "@/app/api/v1/teams/route";
import { GET as get360s } from "@/app/api/v1/feedback-360s/route";
import { GET as get360Results } from "@/app/api/v1/feedback-360s/[id]/results/route";
import { GET as getReviews } from "@/app/api/v1/talent-reviews/route";
import { GET as getReviewRoute } from "@/app/api/v1/talent-reviews/[id]/route";
import { GET as getRoles } from "@/app/api/v1/key-roles/route";
import { GET as getRoleRoute } from "@/app/api/v1/key-roles/[id]/route";
import { changeAssessmentStatus } from "@/lib/data/assessments";
import { list360Templates, start360 } from "@/lib/data/feedback";
import { addPerson } from "@/lib/data/people";
import { addSuccessor, createRole } from "@/lib/data/succession";
import { createReview, savePlacement } from "@/lib/data/talent-reviews";
import { API_RATE_LIMIT, createApiKey, hashApiKey, listApiKeys, revokeApiKey } from "@/lib/data/api-keys";
import { createAssessment, listTemplates } from "@/lib/data/builder";
import { createOrganizationForUser } from "@/lib/data/organizations";
import { setPseudonymous } from "@/lib/data/pseudonyms";
import { hashToken } from "@/lib/invites/token";

// Route handlers call connection() so they are never prerendered; there is no request scope in tests.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection: async () => {} }));

const hasDb = Boolean(process.env.DATABASE_URL);
const BASE = "http://localhost/api/v1";

describe.skipIf(!hasDb)("open API (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@api.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  let owner = { orgId: "", userId: "", email: "" };
  let other = { orgId: "", userId: "", email: "" };
  let readKey = "";
  let writeKey = "";

  async function newOrg(name: string) {
    const userId = crypto.randomUUID();
    await db.insert(user).values({ id: userId, name: "", email: mail(name) });
    userIds.push(userId);
    const orgId = await createOrganizationForUser(db, userId, `API ${name}`);
    orgIds.push(orgId);
    return { orgId, userId, email: mail(name) };
  }
  const call = (handler: (r: Request, ctx: never) => Promise<Response>, path: string, key: string, init: RequestInit = {}, id?: string) =>
    handler(
      new Request(`${BASE}${path}`, { ...init, headers: { authorization: `Bearer ${key}`, "content-type": "application/json", ...init.headers } }),
      { params: Promise.resolve({ id }) } as never,
    );

  beforeAll(async () => {
    owner = await newOrg("owner");
    other = await newOrg("other");
    const r = await createApiKey(db, owner, { name: "Reports", scope: "read" });
    const w = await createApiKey(db, owner, { name: "HR sync", scope: "read_write" });
    if (!r.ok || !w.ok) throw new Error("no key");
    readKey = r.key;
    writeKey = w.key;
  });

  afterEach(() => vi.unstubAllEnvs());

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("stores only a hash of each key, shown once; only owners create or revoke", async () => {
    const rows = await db.select().from(apiKey).where(eq(apiKey.orgId, owner.orgId));
    expect(rows.map((k) => k.keyHash).sort()).toEqual([await hashApiKey(readKey), await hashApiKey(writeKey)].sort());
    expect(JSON.stringify(rows)).not.toContain(readKey.slice(3));
    expect(JSON.stringify(await listApiKeys(db, owner.orgId))).not.toContain("keyHash");
    const practitioner = { ...owner, userId: crypto.randomUUID() };
    expect(await createApiKey(db, practitioner, { name: "x", scope: "read" })).toEqual({ ok: false, reason: "not-owner" });
    const acts = await db.select({ action: activity.action, subject: activity.subject }).from(activity).where(eq(activity.organizationId, owner.orgId));
    expect(acts).toEqual(expect.arrayContaining([{ action: "api_key_created", subject: "HR sync" }]));
  });

  it("refuses missing, wrong and revoked keys, and read-only keys for writes", async () => {
    expect((await call(getPeople, "/people", "")).status).toBe(401);
    expect((await call(getPeople, "/people", `tz_${"a".repeat(43)}`)).status).toBe(401);
    const res = await call(postPerson, "/people", readKey, { method: "POST", body: JSON.stringify({ name: "Kim", email: mail("kim") }) });
    expect(res.status).toBe(403);
    const temp = await createApiKey(db, owner, { name: "Temp", scope: "read" });
    if (!temp.ok) throw new Error();
    expect((await call(getPeople, "/people", temp.key)).status).toBe(200);
    expect(await revokeApiKey(db, owner, temp.id)).toBe("ok");
    expect((await call(getPeople, "/people", temp.key)).status).toBe(401);
    // Another organization's owner can't revoke this one's keys.
    expect(await revokeApiKey(db, other, temp.id)).toBe("not-found");
  });

  it("is off on the demo site", async () => {
    vi.stubEnv("DEMO_MODE", "on");
    expect((await call(getPeople, "/people", readKey)).status).toBe(403);
    expect(await createApiKey(db, owner, { name: "Demo", scope: "read" })).toEqual({ ok: false, reason: "demo" });
  });

  it("limits calls per key per minute", async () => {
    const temp = await createApiKey(db, owner, { name: "Busy", scope: "read" });
    if (!temp.ok) throw new Error();
    await db.update(apiKey).set({ windowStartedAt: new Date(), windowCount: API_RATE_LIMIT }).where(eq(apiKey.id, temp.id));
    expect((await call(getTeams, "/teams", temp.key)).status).toBe(429);
    await db.update(apiKey).set({ windowStartedAt: new Date(Date.now() - 61_000) }).where(eq(apiKey.id, temp.id));
    expect((await call(getTeams, "/teams", temp.key)).status).toBe(200);
  });

  it("adds, reads, changes and removes people and teams in the key's organization only, and logs every call", async () => {
    const t = await call(postTeam, "/teams", writeKey, { method: "POST", body: JSON.stringify({ name: "Sales", groupTags: ["Sales East"] }) });
    expect(t.status).toBe(201);
    const created = await call(postPerson, "/people", writeKey, {
      method: "POST",
      body: JSON.stringify({ name: "Kim Lee", email: mail("kim"), team: "sales", jobTitle: "Lead", level: "Manager", location: "Leeds", orgId: other.orgId }),
    });
    expect(created.status).toBe(201);
    const { person } = await created.json();
    expect(person).toMatchObject({ name: "Kim Lee", email: mail("kim"), team: "Sales", jobTitle: "Lead", code: expect.stringMatching(/^P-/) });
    expect((await call(postPerson, "/people", writeKey, { method: "POST", body: JSON.stringify({ name: "Kim 2", email: mail("kim") }) })).status).toBe(409);
    expect((await call(postPerson, "/people", writeKey, { method: "POST", body: JSON.stringify({ name: "X", email: mail("x"), team: "Nope" }) })).status).toBe(422);

    const patched = await call(patchPerson, `/people/${person.id}`, writeKey, { method: "PATCH", body: JSON.stringify({ jobTitle: "Head of Sales" }) }, person.id);
    const patchedPerson = (await patched.json()).person;
    // Level and location stay when not sent; fairness fields are never in the API.
    expect(patchedPerson).toMatchObject({ name: "Kim Lee", jobTitle: "Head of Sales", team: "Sales", level: "Manager", location: "Leeds" });
    expect(Object.keys(patchedPerson).sort()).toEqual(["code", "email", "id", "jobTitle", "level", "location", "name", "team", "teamId"]);

    // The other organization's key sees none of it.
    const otherKey = await createApiKey(db, other, { name: "Other", scope: "read_write" });
    if (!otherKey.ok) throw new Error();
    expect((await (await call(getPeople, "/people", otherKey.key)).json()).people).toEqual([]);
    expect((await call(getPersonRoute, `/people/${person.id}`, otherKey.key, {}, person.id)).status).toBe(404);
    expect((await call(deletePerson, `/people/${person.id}`, otherKey.key, { method: "DELETE" }, person.id)).status).toBe(404);

    expect((await (await call(getPeople, "/people", readKey)).json()).people).toHaveLength(1);
    expect((await call(deletePerson, `/people/${person.id}`, writeKey, { method: "DELETE" }, person.id)).status).toBe(204);
    expect((await (await call(getPeople, "/people", readKey)).json()).people).toEqual([]);

    const log = await db
      .select({ who: activity.actorEmail, subject: activity.subject })
      .from(activity)
      .where(eq(activity.organizationId, owner.orgId));
    expect(log).toEqual(expect.arrayContaining([
      { who: 'API key "HR sync"', subject: "POST /api/v1/people" },
      { who: 'API key "HR sync"', subject: `DELETE /api/v1/people/${person.id}` },
      { who: 'API key "Reports"', subject: "GET /api/v1/people" },
    ]));
  });

  it("shows codes and no emails in pseudonymous mode", async () => {
    await call(postPerson, "/people", writeKey, { method: "POST", body: JSON.stringify({ name: "Jo Secret", email: mail("jo") }) });
    await setPseudonymous(db, owner.orgId, owner.userId, true);
    const body = await (await call(getPeople, "/people", readKey)).json();
    const id = body.people[0].id;
    const tryEmail = await call(patchPerson, `/people/${id}`, writeKey, { method: "PATCH", body: JSON.stringify({ email: mail("jo") }) }, id);
    expect(tryEmail.status).toBe(422);
    const team = await call(patchPerson, `/people/${id}`, writeKey, { method: "PATCH", body: JSON.stringify({ jobTitle: "Analyst" }) }, id);
    expect((await team.json()).person).toMatchObject({ email: null, jobTitle: "Analyst" });
    await setPseudonymous(db, owner.orgId, owner.userId, false);
    expect(body.people).toEqual([expect.objectContaining({ name: expect.stringMatching(/^P-\d{4}$/), email: null })]);
    expect(JSON.stringify(body)).not.toContain("Secret");
    expect(JSON.stringify(body)).not.toContain(mail("jo"));
  });

  it("gives results only once a survey has finished, with the floor, the subtraction rule and no comments", async () => {
    const pulse = (await listTemplates(db, owner.orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, owner.orgId, pulse.id, "API pulse"))!;
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await db.insert(invite).values({ assessmentId: id, email: mail("respondent"), tokenHash: hashToken(`t-${run}`) });
    const add = async (rating: number, group: string) => {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: group, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) =>
          i.type === "rating"
            ? { responseId: r.id, itemId: i.id, rating, dontKnow: false }
            : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: `Secret words about the manager ${rating}` },
        ),
      );
    };
    for (let n = 0; n < 4; n++) await add(4, "Ops");
    const list = await (await call(getAssessments, "/assessments", readKey)).json();
    expect(list.assessments.find((a: { id: string }) => a.id === id)).toMatchObject({ status: "open", finished: false });
    expect(JSON.stringify(list)).not.toMatch(/responses/);
    expect((await call(getResultsRoute, `/assessments/${id}/results`, readKey, {}, id)).status).toBe(409);

    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));
    const locked = await (await call(getResultsRoute, `/assessments/${id}/results`, readKey, {}, id)).json();
    expect(locked).toEqual({ state: "locked", message: expect.any(String) });

    // Reopen, add more: Ops 6, Sales 2, Fin 1. Sales and Fin can't show, and Ops can't either (total - Ops = 3).
    await db.update(assessment).set({ status: "open", resultsFrozenAt: null, frozenResults: null }).where(eq(assessment.id, id));
    for (let n = 0; n < 2; n++) await add(4, "Ops");
    for (let n = 0; n < 2; n++) await add(1, "Sales");
    await add(2, "Fin");
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));
    const res = await call(getResultsRoute, `/assessments/${id}/results`, readKey, {}, id);
    const ready = await res.json();
    expect(ready).toMatchObject({ state: "ready", responses: 9, groups: [] });
    expect(ready.hiddenGroups.sort()).toEqual(["Fin", "Ops", "Sales"]);
    const json = JSON.stringify(ready);
    for (const leak of ["Secret", mail("respondent"), "examples", "comments"]) expect(json).not.toContain(leak);
    // Close again with one more Ops answer: total 10, Ops 7 and everyone else 3, so still no group;
    // then two more Sales and one Fin: Ops 7, others 6, and Ops shows.
    await db.update(assessment).set({ status: "open", resultsFrozenAt: null, frozenResults: null }).where(eq(assessment.id, id));
    await add(4, "Ops");
    for (let n = 0; n < 2; n++) await add(1, "Sales");
    await add(2, "Fin");
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));
    const shown = await (await call(getResultsRoute, `/assessments/${id}/results`, readKey, {}, id)).json();
    expect(shown.responses).toBe(13);
    expect(shown.groups.map((g: { name: string; responses: number }) => [g.name, g.responses])).toEqual([["Ops", 7]]);
    expect(JSON.stringify(shown)).not.toContain("Secret");
    // Another organization can't read it.
    const otherKey = await createApiKey(db, other, { name: "Other 2", scope: "read" });
    if (!otherKey.ok) throw new Error();
    expect((await call(getResultsRoute, `/assessments/${id}/results`, otherKey.key, {}, id)).status).toBe(404);
  });
  it("reads 360s, talent reviews and succession without raters, comments, notes or proposals", async () => {
    const org = await newOrg("talent");
    const key = await createApiKey(db, org, { name: "Talent", scope: "read" });
    if (!key.ok) throw new Error();
    const [t] = await db.insert(team).values({ orgId: org.orgId, name: "Ops" }).returning();
    const kim = await addPerson(db, org.orgId, { name: "Kim Halvorsen", email: mail("kim"), jobTitle: "Lead", teamId: t.id });
    const ben = await addPerson(db, org.orgId, { name: "Ben Okafor", email: mail("ben"), jobTitle: "Analyst", teamId: t.id });
    if (!kim.ok || !ben.ok) throw new Error();

    // A 360 open with 6 raters: listed, no counts, no results until it closes.
    const set = (await list360Templates(db, org.orgId)).find((x) => x.name === "Leadership 360")!;
    const started = await start360(db, org.orgId, { personId: kim.id, templateId: set.id });
    if (!started.ok) throw new Error();
    const id = started.id;
    await changeAssessmentStatus(db, org.orgId, id, "open");
    const items = await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, id)).orderBy(asc(item.position));
    const rate = async (group: string, rating: number) => {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: group, submittedOn: "2026-12-17" }).returning();
      await db.insert(answer).values(
        items.map((i): typeof answer.$inferInsert => (i.type === "rating" ? { responseId: r.id, itemId: i.id, rating } : { responseId: r.id, itemId: i.id, comment: "Secret comment about listening" })),
      );
    };
    for (let n = 0; n < 6; n++) await rate("peer", 4);
    await rate("manager", 1);
    const list = await (await call(get360s, "/feedback-360s", key.key)).json();
    expect(list.feedback360s).toEqual([expect.objectContaining({ id, person: "Kim Halvorsen", finished: false })]);
    expect(JSON.stringify(list)).not.toMatch(/responses|raters|@/);
    expect((await call(get360Results, `/feedback-360s/${id}/results`, key.key, {}, id)).status).toBe(409);
    await changeAssessmentStatus(db, org.orgId, id, "close");
    const ready = await (await call(get360Results, `/feedback-360s/${id}/results`, key.key, {}, id)).json();
    expect(ready).toMatchObject({ state: "ready", responses: 7 });
    // The manager's one rating never shows on its own: Peers can't show either, or All raters minus Peers would give it.
    expect(ready.groups).toEqual([]);
    const json = JSON.stringify(ready);
    for (const leak of ["Secret", "keywords", mail("kim"), "Manager", "distribution", "dontKnow", "rated"]) expect(json).not.toContain(leak);
    expect(ready.all.overall).toBeCloseTo(3.57, 1);
    // Reopened, it is open again: 409, no live figures.
    expect(await changeAssessmentStatus(db, org.orgId, id, "reopen")).toBe("ok");
    expect((await call(get360Results, `/feedback-360s/${id}/results`, key.key, {}, id)).status).toBe(409);
    await changeAssessmentStatus(db, org.orgId, id, "close");
    // A survey id isn't a 360, and a 360 isn't in another organization.
    const otherKey = await createApiKey(db, other, { name: "Other talent", scope: "read" });
    if (!otherKey.ok) throw new Error();
    expect((await call(get360Results, `/feedback-360s/${id}/results`, otherKey.key, {}, id)).status).toBe(404);

    // A talent review: placements and boxes, never notes.
    const review = await createReview(db, org.orgId, { name: "H2 review", reviewOn: "2026-12-01", teamIds: [t.id], fromReviewId: null });
    if (!review.ok) throw new Error();
    await savePlacement(db, org.orgId, review.id, ben.id, { performance: "medium", potential: "high", note: "Secret placement note" });
    const reviews = await (await call(getReviews, "/talent-reviews", key.key)).json();
    expect(reviews.talentReviews).toEqual([expect.objectContaining({ id: review.id, name: "H2 review", status: "open" })]);
    const one = await (await call(getReviewRoute, `/talent-reviews/${review.id}`, key.key, {}, review.id)).json();
    expect(one.talentReview.placements).toContainEqual(
      expect.objectContaining({ personId: ben.id, person: "Ben Okafor", performance: "medium", potential: "high", box: { number: 2, name: "Growing fast" } }),
    );
    expect(JSON.stringify(one)).not.toMatch(/Secret|note|proposal/i);
    expect((await call(getReviewRoute, `/talent-reviews/${review.id}`, otherKey.key, {}, review.id)).status).toBe(404);

    // Succession: holder, bench and successors' readiness, never notes.
    const role = await createRole(db, org.orgId, { title: "Head of Ops", teamId: t.id, holderPersonId: kim.id });
    if (!role.ok) throw new Error();
    expect(await addSuccessor(db, org.orgId, role.id, ben.id, { readiness: "ready_now", note: "Secret successor note" })).toBe("ok");
    const roles = await (await call(getRoles, "/key-roles", key.key)).json();
    expect(roles.keyRoles).toEqual([expect.objectContaining({ title: "Head of Ops", holder: "Kim Halvorsen", bench: { readyNow: 1, readyLater: 0 } })]);
    const detail = await (await call(getRoleRoute, `/key-roles/${role.id}`, key.key, {}, role.id)).json();
    expect(detail.keyRole.successors).toEqual([{ personId: ben.id, person: "Ben Okafor", team: "Ops", readiness: "ready_now" }]);
    expect(JSON.stringify(detail)).not.toMatch(/Secret|note|planId/i);
    expect((await call(getRoleRoute, `/key-roles/${role.id}`, otherKey.key, {}, role.id)).status).toBe(404);

    // Pseudonymous mode: codes everywhere a person is named.
    await setPseudonymous(db, org.orgId, org.userId, true);
    const coded = JSON.stringify([
      await (await call(get360s, "/feedback-360s", key.key)).json(),
      await (await call(getReviewRoute, `/talent-reviews/${review.id}`, key.key, {}, review.id)).json(),
      await (await call(getRoleRoute, `/key-roles/${role.id}`, key.key, {}, role.id)).json(),
    ]);
    expect(coded).not.toMatch(/Kim|Ben|Halvorsen|Okafor/);
    expect(coded).toMatch(/P-\d{4}/);
  });
});
