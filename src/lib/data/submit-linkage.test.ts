/**
 * Someone reading the database must not be able to match a response to an
 * invite. Postgres tags every row with the transaction that wrote it (xmin),
 * against a real database (skipped without DATABASE_URL; always runs in CI).
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/db";
import { answer, assessment, invite, item, organization, response } from "@/db/schema";
import { hashToken, newToken } from "@/lib/invites/token";
import { createAssessment, listTemplates } from "./builder";
import { cleanUpOrganization } from "./retention";
import { rewriteShuffled } from "./rewrite";
import { HIDE_AMONG, saveProgress, submitResponse } from "./survey";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("submitted answers can't be matched to invites (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgId = "";

  beforeAll(async () => {
    [{ id: orgId }] = await db.insert(organization).values({ name: "Linkage" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(eq(organization.id, orgId));
    await client.end();
  });

  it("gives every used invite, response and answer the same transaction tag, and loses nothing", async () => {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, "Linkage test"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    const people = Array.from({ length: 6 }, (_, n) => ({ email: `p${n}@acme.test`, token: newToken(), rating: (n % 5) + 1 }));
    await db.insert(invite).values(
      people.map((p) => ({ assessmentId: id, email: p.email, tokenHash: hashToken(p.token), sentAt: new Date() })),
    );
    // Submit all but one, two of them at the same moment.
    const send = (p: (typeof people)[number]) =>
      submitResponse(db, p.token, Object.fromEntries(items.filter((i) => i.type === "rating").map((i) => [i.id, { rating: p.rating }])));
    const [first, second, ...rest] = people.slice(0, 5);
    expect(await Promise.all([send(first), send(second)])).toEqual([{ ok: true }, { ok: true }]);
    for (const p of rest) expect(await send(p)).toEqual({ ok: true });

    const tags = await db.execute<{ xmin: string }>(sql`
      select xmin::text as xmin from invite where assessment_id = ${id} and used
      union all select xmin::text from response where assessment_id = ${id}
      union all select a.xmin::text from answer a join response r on r.id = a.response_id where r.assessment_id = ${id}`);
    expect(new Set([...tags].map((t) => t.xmin)).size).toBe(1);

    const stored = await db
      .select({ rating: answer.rating })
      .from(answer)
      .innerJoin(response, eq(response.id, answer.responseId))
      .where(eq(response.assessmentId, id));
    const ratingCount = items.filter((i) => i.type === "rating").length;
    expect(stored.map((a) => a.rating).sort()).toEqual(
      people.slice(0, 5).flatMap((p) => Array<number>(ratingCount).fill(p.rating)).sort(),
    );
    const used = await db.select({ email: invite.email, used: invite.used }).from(invite).where(eq(invite.assessmentId, id));
    expect(used.filter((u) => u.used)).toHaveLength(5);
  });

  /** A survey with `count` people in each group, all but the last of whom have answered. */
  async function answered(name: string, groups: (string | null)[], count: number) {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, name))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = (await db.select().from(item).where(eq(item.assessmentId, id))).filter((i) => i.type === "rating");
    const people = groups.flatMap((groupTag) =>
      Array.from({ length: count }, (_, n) => ({ assessmentId: id, groupTag, email: `${groupTag}${n}@acme.test`, token: newToken(), used: n < count - 1 })),
    );
    await db.insert(invite).values(people.map(({ token, ...p }) => ({ ...p, tokenHash: hashToken(token), sentAt: new Date() })));
    const submittedOn = new Date().toISOString().slice(0, 10);
    const rows = await db.insert(response).values(people.filter((p) => p.used).map(({ groupTag }) => ({ assessmentId: id, groupTag, submittedOn }))).returning();
    await db.insert(answer).values(rows.flatMap((r) => items.map((i) => ({ responseId: r.id, itemId: i.id, rating: 2 }))));
    const send = (group: string | null) =>
      submitResponse(db, people.find((p) => p.groupTag === group && !p.used)!.token, Object.fromEntries(items.map((i) => [i.id, { rating: 5 }])));
    const read = () =>
      db.execute<{ id: string; group: string | null; tag: string; answer_tags: string[]; ratings: number; place: string }>(sql`
        select r.id, r.group_tag as group, r.xmin::text as tag, array_agg(distinct a.xmin::text) as answer_tags, sum(a.rating)::int as ratings, r.ctid::text as place
        from response r join answer a on a.response_id = r.id where r.assessment_id = ${id} group by r.id order by r.ctid`);
    const invites = () => db.execute<{ group: string | null; tag: string }>(sql`select group_tag as group, xmin::text as tag from invite where assessment_id = ${id} and used`);
    return { id, items: items.length, send, read, invites };
  }

  it("hides a new response among everyone in its group that day, and leaves other groups alone", async () => {
    const s = await answered("Linkage by group", ["Sales", "Ops", null], 8);
    const before = new Map((await s.read()).map((r) => [r.id, r]));
    expect(await s.send("Sales")).toEqual({ ok: true });
    const after = [...(await s.read())];
    expect(after).toHaveLength(22);
    const sales = after.filter((r) => r.group === "Sales");
    const tags = new Set([...sales.flatMap((r) => [r.tag, ...r.answer_tags]), ...[...(await s.invites())].filter((i) => i.group === "Sales").map((i) => i.tag)]);
    expect(sales).toHaveLength(8);
    expect(tags.size).toBe(1);
    // Nothing else moved, and every earlier answer is still there.
    for (const r of after) {
      if (r.group !== "Sales") expect(r).toEqual(before.get(r.id));
      else expect(r.ratings).toBe(s.items * (before.has(r.id) ? 2 : 5));
    }
  });

  it("in a big group, hides a new response among many picked at random", async () => {
    const s = await answered("Linkage in a big group", [null], HIDE_AMONG + 41);
    const before = new Set([...(await s.read())].map((r) => r.id));
    expect(await s.send(null)).toEqual({ ok: true });
    const after = [...(await s.read())];
    expect(after).toHaveLength(HIDE_AMONG + 41);
    const newest = after.find((r) => !before.has(r.id))!;
    expect(after.filter((r) => r.tag === newest.tag)).toHaveLength(HIDE_AMONG + 1);
    for (const r of after) expect(r.answer_tags.includes(newest.tag)).toBe(r.tag === newest.tag);
    expect(newest.answer_tags).toEqual([newest.tag]);
    expect([...(await s.invites())].filter((i) => i.tag === newest.tag)).toHaveLength(HIDE_AMONG + 1);
  });

  it("stores used invites in an order that says nothing about who answered when", async () => {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, "Linkage order"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = (await db.select().from(item).where(eq(item.assessmentId, id))).filter((i) => i.type === "rating");
    const people = Array.from({ length: 12 }, (_, n) => ({ email: `o${n}@acme.test`, token: newToken() }));
    await db.insert(invite).values(people.map((p) => ({ assessmentId: id, email: p.email, tokenHash: hashToken(p.token), sentAt: new Date() })));
    const order = [7, 2, 10, 0, 5, 11, 3, 8, 1, 6];
    for (const n of order) expect(await submitResponse(db, people[n].token, Object.fromEntries(items.map((i) => [i.id, { rating: 3 }])))).toEqual({ ok: true });
    const stored = [...(await db.execute<{ email: string }>(sql`select email from invite where assessment_id = ${id} and used order by ctid`))].map((r) => r.email);
    const sent = order.map((n) => people[n].email);
    expect([...stored].sort()).toEqual([...sent].sort());
    // By chance these would match about once in two million runs.
    expect(stored).not.toEqual(sent);
    expect(stored).not.toEqual([...sent].reverse());
  });

  it("keeps every answer exactly as it was given", async () => {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, "Linkage content"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    await db.insert(item).values([{ assessmentId: id, type: "recommend", text: "Recommend?" }]);
    const [recommend] = (await db.select().from(item).where(eq(item.assessmentId, id))).filter((i) => i.type === "recommend");
    const people = Array.from({ length: 3 }, (_, n) => ({ email: `c${n}@acme.test`, token: newToken() }));
    await db.insert(invite).values(people.map((p) => ({ assessmentId: id, email: p.email, tokenHash: hashToken(p.token), sentAt: new Date() })));
    const comment = 'She said "no", then:\nline two \\ back\\slash, {braces}, null, 日本語 🎉';
    const given = Object.fromEntries(
      items.map((i, n) => [i.id, i.type === "comment" ? { comment } : n === 0 ? { dontKnow: true } : { rating: 4 }]),
    );
    const links = async () => (await db.select().from(invite).where(eq(invite.assessmentId, id))).map((i) => JSON.stringify({ ...i, used: true })).sort();
    const linksBefore = await links();
    const read = () => db.select({ itemId: answer.itemId, rating: answer.rating, dontKnow: answer.dontKnow, comment: answer.comment, choice: answer.choice, responseId: answer.responseId }).from(answer).innerJoin(response, eq(response.id, answer.responseId)).where(eq(response.assessmentId, id));
    expect(await submitResponse(db, people[0].token, { ...given, [recommend.id]: { choice: 9 } })).toEqual({ ok: true });
    const first = await read();
    expect(first.filter((a) => a.comment === comment)).toHaveLength(items.filter((i) => i.type === "comment").length);
    expect(first.some((a) => a.choice === 9)).toBe(true);
    for (const p of people.slice(1)) expect(await submitResponse(db, p.token, { ...given, [recommend.id]: { choice: 2 } })).toEqual({ ok: true });
    const sort = (rows: typeof first) => rows.map((r) => JSON.stringify(r)).sort();
    expect(sort((await read()).filter((a) => a.responseId === first[0].responseId))).toEqual(sort(first));
    expect(await links()).toEqual(linksBefore);
    // A late autosave from another tab leaves nothing beside a used invite.
    expect(await saveProgress(db, people[0].token, given)).toBe("used");
  });

  it("makes the cleanup wait for answers being sent, so it passes over nobody", async () => {
    const leaver = (await listTemplates(db, orgId)).find((t) => t.name === "Leaver survey")!;
    const id = (await createAssessment(db, orgId, leaver.id, "Linkage cleanup"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const [old] = await db.insert(invite).values({ assessmentId: id, email: "old@acme.test", tokenHash: hashToken(newToken()), used: true, sentAt: new Date("2026-01-01") }).returning();
    let cleaned: Promise<unknown> = Promise.resolve();
    // Holds the lock and rewrites the row, as submitResponse does.
    await db.transaction(async (tx) => {
      await tx.select().from(assessment).where(eq(assessment.id, id)).for("no key update");
      await rewriteShuffled(tx as unknown as Db, invite, sql`${invite.id} = ${old.id}`);
      cleaned = cleanUpOrganization(db, orgId);
      await new Promise((r) => setTimeout(r, 200));
    });
    await cleaned;
    expect((await db.select().from(invite).where(eq(invite.assessmentId, id))).map((i) => i.email)).toEqual([""]);
  });
});
