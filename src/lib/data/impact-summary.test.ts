/**
 * The optional AI impact summary: Talentz's own sentences with no key or on
 * failure, and the AI gets only shown figures, with titles redacted and no
 * 360 cohorts or talent reviews. Database tests skip without DATABASE_URL.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { assessment, organization, person } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import type { Scores } from "@/lib/scoring/score";
import type { ImpactSeries } from "./impact";
import { draftImpactSummary, impactSummaryLines } from "./impact-summary";
import { RESULTS_VERSION } from "./results";

const hasDb = Boolean(process.env.DATABASE_URL);
const point = (value: number, at: string) => ({ sourceId: "x", label: "Round", at, value });

describe("impactSummaryLines", () => {
  it("leaves out 360 cohorts and talent reviews, and redacts titles", () => {
    const base = { href: "/dashboard/x", changeId: null, target: null, points: [point(3, "2026-03-01T00:00:00Z"), point(3.6, "2026-09-01T00:00:00Z")] };
    const lines = impactSummaryLines([
      { ...base, key: "s", kind: "survey", unit: "score", title: "Pulse for Jordan Lee", parts: [{ name: "Trust in Sam", points: base.points }] },
      { ...base, key: "c", kind: "cohort", unit: "score", title: "Alex directs" },
      { ...base, key: "r", kind: "review", unit: "share", title: "Top row of the 9-box" },
    ] as ImpactSeries[]);
    const text = lines.join("\n");
    expect(text).toContain("rose from 3.00 to 3.60");
    for (const leak of ["Jordan", "Lee", "Sam", "Alex", "9-box", "dashboard"]) expect(text).not.toContain(leak);
  });
});

function ready(name: string, mean: number) {
  const scores: Scores = { responses: 8, overall: { mean, rated: 8, dontKnow: 0, distribution: [0, 0, 0, 8, 0] }, competencies: [] };
  return { version: RESULTS_VERSION, results: { state: "ready", name, sectionLabel: "competency", responses: 8, scores, comments: [{ text: "Secret comment" }], themes: [], groups: [], items: [] } };
}

describe.skipIf(!hasDb)("AI impact summary (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgId = "";

  beforeAll(async () => {
    [{ id: orgId }] = await db.insert(organization).values({ name: "Summary Co" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgId].filter(Boolean)));
    await client.end();
  });

  it("has nothing to say until something changed, then uses Talentz's sentences without a key", async () => {
    expect(await draftImpactSummary(db, orgId, {})).toEqual({ ok: false, reason: "nothing" });
    const [first] = await db.insert(assessment).values({ orgId, name: "Pulse", status: "closed", frozenResults: ready("Pulse", 3.2) as never, resultsFrozenAt: new Date("2026-03-01T00:00:00Z") }).returning();
    await db.insert(assessment).values({ orgId, name: "Pulse", status: "closed", frozenResults: ready("Pulse", 3.9) as never, resultsFrozenAt: new Date("2026-09-01T00:00:00Z"), parentAssessmentId: first.id });
    const bundled = await draftImpactSummary(db, orgId, {});
    expect(bundled).toMatchObject({ ok: true, source: "bundled" });
    if (!bundled.ok) throw new Error();
    expect(bundled.paragraphs[0]).toContain("Pulse rose from 3.20 to 3.90");
  });

  it("sends only the shown sentences to the AI, and falls back when it fails or is slow", async () => {
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ paragraphs: ["Pulse scores rose."] }));
    expect(await draftImpactSummary(db, orgId, {}, { client: { completeJson } })).toEqual({ ok: true, source: "ai", paragraphs: ["Pulse scores rose."] });
    const sent = JSON.stringify(completeJson.mock.calls);
    expect(sent).toContain("rose from 3.20 to 3.90");
    for (const leak of ["Secret comment", orgId, "responses"]) expect(sent).not.toContain(leak);

    const failing = vi.fn<AiClient["completeJson"]>(async () => "not json");
    expect(await draftImpactSummary(db, orgId, {}, { client: { completeJson: failing } })).toMatchObject({ source: "bundled", notice: expect.stringContaining("couldn't help") });
    // Names of the organization's people are taken out of titles, wherever they are.
    await db.insert(person).values({ orgId, name: "Priya Natarajan", email: "pn@summary.test", code: "P-7001" });
    await db.update(assessment).set({ name: "Priya onboarding pulse" }).where(eq(assessment.orgId, orgId));
    completeJson.mockClear();
    await draftImpactSummary(db, orgId, {}, { client: { completeJson } });
    expect(JSON.stringify(completeJson.mock.calls)).not.toContain("Priya");

    // A group's figures never go to the AI.
    completeJson.mockClear();
    expect(await draftImpactSummary(db, orgId, { group: "Sales" }, { client: { completeJson } })).toMatchObject({ ok: false });
    const grouped = ready("Pulse", 3.5);
    (grouped.results as Record<string, unknown>).groups = [{ name: "Sales", shown: true, scores: grouped.results.scores }];
    await db.update(assessment).set({ frozenResults: grouped as never }).where(eq(assessment.orgId, orgId));
    expect(await draftImpactSummary(db, orgId, { group: "Sales" }, { client: { completeJson } })).toMatchObject({ ok: true, source: "bundled" });
    expect(completeJson).not.toHaveBeenCalled();

    const slow = vi.fn<AiClient["completeJson"]>(() => new Promise(() => {}));
    expect(await draftImpactSummary(db, orgId, {}, { client: { completeJson: slow }, timeoutMs: 50 })).toMatchObject({ source: "bundled" });
  });
});
