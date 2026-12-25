/**
 * Change rehearsal against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI). The AI is a stand-in that records what it was sent.
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, competency, item, organization, person, response, template, user } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { CONCERNS, SAMPLE_DRAFT } from "@/lib/rehearsal/concerns";
import { createAssessment } from "./builder";
import { attachAssessment, createChange } from "./changes";
import { READINESS_TEMPLATE_KEY } from "./readiness";
import { rehearse } from "./rehearsal";
import { createStakeholder } from "./stakeholders";

const hasDb = Boolean(process.env.DATABASE_URL);
const good = {
  concerns: CONCERNS.map((id) => ({ id, reaction: `May doubt ${id}.`, questions: ["Why?"] })),
  lines: [],
  rewrite: "A plainer version.",
};

describe.skipIf(!hasDb)("change rehearsal (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Rehearsal A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Rehearsal B" }).returning();
    await db.insert(person).values({ orgId: orgA, name: "Jordan Lee", email: "jordan@example.com", code: "P-1" });
    await db.insert(user).values({ id: `rehearsal-${orgA}`, name: "Morgan Vale", email: `rehearsal-${orgA}@example.com`, emailVerified: true, organizationId: orgA, organizationRole: "manager" });
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(user).where(eq(user.organizationId, orgA));
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function change(groups: string[]) {
    const changeId = await createChange(db, orgA, { name: "New rota", description: null, startDate: "2027-01-10", goLiveDate: null });
    const [readiness] = await db.select().from(template).where(eq(template.key, READINESS_TEMPLATE_KEY));
    const id = (await createAssessment(db, orgA, readiness.id, "Rota readiness"))!;
    await attachAssessment(db, orgA, changeId, id, "Baseline");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = (await db.select().from(item).where(eq(item.assessmentId, id))).filter((i) => i.type === "rating");
    for (const groupTag of groups) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(items.map((i) => ({ responseId: r.id, itemId: i.id, rating: 2, dontKnow: false, comment: null })));
    }
    return changeId;
  }
  const many = (n: number, group: string) => Array<string>(n).fill(group);
  async function run(changeId: string, ai?: AiClient, timeoutMs?: number) {
    const result = await rehearse(db, orgA, changeId, SAMPLE_DRAFT, { client: ai, timeoutMs });
    if (!result.ok) throw new Error(result.error);
    return result.rehearsal;
  }

  it("uses no figures under 5 responses, and shows a group only at 5", async () => {
    const locked = await run(await change(many(4, "Ops")));
    expect(locked.round).toBeNull();
    expect(JSON.stringify(locked)).not.toContain("Ops");

    const ready = await run(await change([...many(5, "Ops"), ...many(5, "Sales")]));
    expect(ready).toMatchObject({ round: "Baseline", source: "built-in", hiddenGroups: false });
    expect(ready.audiences[0].title).toBe("Ops and Sales");
  });

  it("leaves out small groups, and groups that would give them away by subtraction", async () => {
    const small = await run(await change([...many(5, "Ops"), ...many(5, "Sales"), ...many(4, "Legal")]));
    expect(JSON.stringify(small)).not.toContain("Legal");
    expect(small.hiddenGroups).toBe(true);
    // 5 shown of 9 would leave 4 to work out, so nobody shows on their own.
    const left = await run(await change([...many(5, "Ops"), ...many(4, "Legal")]));
    expect(left.audiences.map((a) => a.title)).toEqual(["Everyone who answered"]);
  });

  it("keeps to the last round with enough answers, and leaves out an area too few rated", async () => {
    const changeId = await change([...many(5, "Ops"), ...many(5, "Sales")]);
    const [readiness] = await db.select().from(template).where(eq(template.key, READINESS_TEMPLATE_KEY));
    const later = (await createAssessment(db, orgA, readiness.id, "Later"))!;
    await attachAssessment(db, orgA, changeId, later, "Mid-point");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, later));
    for (const groupTag of many(4, "Night crew")) await db.insert(response).values({ assessmentId: later, groupTag, submittedOn: "2026-12-13" });
    const out = await run(changeId);
    expect(out.round).toBe("Baseline");
    expect(JSON.stringify(out)).not.toContain("Night crew");

    // One person in Ops doesn't know about any "Capacity" statement: 4 ratings, so no figure for it.
    const second = await change([...many(5, "Ops"), ...many(5, "Sales")]);
    const [round] = await db.select({ id: assessment.id }).from(assessment).where(eq(assessment.changeId, second));
    const capacity = await db
      .select({ id: item.id })
      .from(item)
      .innerJoin(competency, eq(competency.id, item.competencyId))
      .where(and(eq(item.assessmentId, round.id), eq(competency.name, "Capacity")));
    const [someone] = await db.select().from(response).where(and(eq(response.assessmentId, round.id), eq(response.groupTag, "Ops")));
    await db
      .update(answer)
      .set({ rating: null, dontKnow: true })
      .where(and(eq(answer.responseId, someone.id), inArray(answer.itemId, capacity.map((c) => c.id))));
    const basis = (await run(second)).audiences.flatMap((a) => a.basis).find((b) => b.startsWith("Ops"));
    expect(basis).toBeTruthy();
    expect(basis).not.toContain("Capacity");
  });

  it("sends the AI the draft alone: no groups, figures, stakeholders or known names", async () => {
    const changeId = await change([...many(5, "Ops"), ...many(5, "Field crew")]);
    for (const name of ["Priya Shah", "Omar Diaz"]) {
      await createStakeholder(db, orgA, changeId, { name, group: "Board", notes: "Unhappy", influence: 5, support: 1, action: null, actionOwner: "Kim Woo" });
    }
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify(good));
    const result = await rehearse(db, orgA, changeId, `${SAMPLE_DRAFT}\nThanks to Jordan Lee, Priya, Kim and Morgan.`, { client: { completeJson } });
    expect(result.ok && result.rehearsal).toMatchObject({ source: "ai", rewrite: "A plainer version." });
    expect(result.ok && result.rehearsal.audiences.map((a) => a.title)).toEqual(["Field crew and Ops", "Influential people with doubts"]);
    expect(completeJson).toHaveBeenCalledTimes(1);
    const { system, prompt } = completeJson.mock.calls[0][0];
    for (const secret of ["Ops", "Field crew", "2.00", "Baseline", "New rota", "Board", "Unhappy", "Jordan", "Lee", "Priya", "Omar", "Kim", "Morgan"]) {
      expect(system + prompt).not.toContain(secret);
    }
  });

  it("falls back to the built-in rules when the AI fails, is slow or answers badly", async () => {
    const changeId = await change([]);
    const bad: AiClient[] = [
      { completeJson: async () => Promise.reject(new Error("503")) },
      { completeJson: () => new Promise(() => {}) },
      { completeJson: async () => "{}" },
    ];
    for (const ai of bad) {
      const out = await run(changeId, ai, 50);
      expect(out.source).toBe("built-in");
      expect(out.notice).toContain("built-in rules");
      expect(out.lines.length).toBeGreaterThan(0);
    }
  });

  it("refuses another organization's change and an empty draft", async () => {
    const changeId = await change([]);
    expect(await rehearse(db, orgB, changeId, SAMPLE_DRAFT)).toEqual({ ok: false, error: "This change no longer exists." });
    expect((await rehearse(db, orgA, changeId, " ")).ok).toBe(false);
  });
});
