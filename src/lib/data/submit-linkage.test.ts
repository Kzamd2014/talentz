/**
 * Someone reading the database must not be able to match a response to an
 * invite. Postgres tags every row with the transaction that wrote it (xmin),
 * against a real database (skipped without DATABASE_URL; always runs in CI).
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, invite, item, organization, response } from "@/db/schema";
import { hashToken, newToken } from "@/lib/invites/token";
import { createAssessment, listTemplates } from "./builder";
import { submitResponse } from "./survey";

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

  it("gives every invite, response and answer the same transaction tag, and loses nothing", async () => {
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
      select xmin::text as xmin from invite where assessment_id = ${id}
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
});
