/**
 * Impact share links against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI): a link shows the figures saved when it was made, never
 * live ones; 360 cohorts and talent reviews stay on the dashboard; nothing
 * names a person, in pseudonymous mode too; links expire, turn off and count
 * visits; organizations are kept apart.
 */
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, impactShare, organization, person, talentPlacement, talentReview } from "@/db/schema";
import type { Scores } from "@/lib/scoring/score";
import type { ImpactSeries } from "./impact";
import { createImpactShare, forSharing, getSharedImpact, listImpactShares, turnOffImpactShare } from "./impact-share";
import { RESULTS_VERSION } from "./results";

const hasDb = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;

function scores(mean: number): Scores {
  return {
    responses: 8,
    overall: { mean, rated: 8, dontKnow: 0, distribution: [0, 0, 0, 8, 0] },
    competencies: [{ competencyId: "c1", name: "Trust", target: 4, mean, gap: 0, rated: 8, dontKnow: 0, distribution: [0, 0, 0, 8, 0], items: [] }],
  };
}
const ready = (name: string, mean: number) => ({
  version: RESULTS_VERSION,
  results: { state: "ready", name, sectionLabel: "competency", responses: 8, scores: scores(mean), comments: [], themes: [], groups: [], items: [] },
});

describe("forSharing", () => {
  const point = (sourceId: string, value: number) => ({ sourceId, label: "Spring", at: "2026-03-01T00:00:00Z", value });
  const base = { title: "T", href: "/dashboard/x", changeId: "c", target: null, points: [point("r1", 1), point("r2", 2)] };
  it("leaves out 360 cohorts, talent reviews, bench strength under 5 key roles, ids and links", () => {
    const shared = forSharing({
      hidden: 1,
      series: [
        { ...base, key: "s", kind: "survey", unit: "score" },
        { ...base, key: "c", kind: "cohort", unit: "score" },
        { ...base, key: "r", kind: "review", unit: "share" },
        { ...base, key: "b4", kind: "bench", unit: "roles", target: 4 },
        { ...base, key: "b5", kind: "bench", unit: "roles", target: 5 },
      ] as ImpactSeries[],
    });
    expect(shared.hidden).toBe(1);
    expect(shared.series.map((s) => [s.kind, s.target])).toEqual([["survey", null], ["bench", 5]]);
    expect(shared.series[0]).toMatchObject({ href: "", changeId: null });
    expect(JSON.stringify(shared)).not.toMatch(/r1|r2|dashboard/);
  });
});

describe.skipIf(!hasDb)("impact share links (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const input = { label: "Leadership team", days: 30, period: "12", changeId: null, group: null };

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Share A", pseudonymous: true }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Share B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function round(name: string, mean: number, frozenAt: Date, parentAssessmentId: string | null = null) {
    const [row] = await db
      .insert(assessment)
      .values({ orgId: orgA, name, status: "closed", frozenResults: ready(name, mean) as never, resultsFrozenAt: frozenAt, parentAssessmentId })
      .returning({ id: assessment.id });
    return row.id;
  }

  it("needs change to show, a label and a known length", async () => {
    const first = await round("Pulse", 3.4, ago(200));
    expect(await createImpactShare(db, orgA, null, input, now)).toEqual({ ok: false, reason: "nothing" });
    await round("Pulse", 3.8, ago(100), first);
    expect(await createImpactShare(db, orgA, null, { ...input, label: "  " }, now)).toEqual({ ok: false, reason: "label" });
    expect(await createImpactShare(db, orgA, null, { ...input, days: 5 }, now)).toEqual({ ok: false, reason: "days" });
  });

  let token = "";
  let shareId = "";

  it("shows the figures saved when the link was made, not live ones, and names nobody", async () => {
    // A closed talent review whose people are named on the dashboard (as codes in pseudonymous mode).
    const people = await db
      .insert(person)
      .values(Array.from({ length: 6 }, (_, i) => ({ orgId: orgA, name: `Zelda Quill ${i}`, email: `zq${i}@share.test`, code: `P-90${i}` })))
      .returning({ id: person.id });
    for (const [n, closedAt] of [[0, ago(150)], [1, ago(50)]] as const) {
      const [review] = await db.insert(talentReview).values({ orgId: orgA, name: `Review ${n}`, reviewOn: closedAt.toISOString().slice(0, 10), status: "closed", closedAt }).returning();
      await db.insert(talentPlacement).values(people.map((p, i) => ({ reviewId: review.id, personId: p.id, performance: "high" as const, potential: i <= n ? ("high" as const) : ("medium" as const) })));
    }

    const made = await createImpactShare(db, orgA, null, input, now);
    if (!made.ok) throw new Error(made.reason);
    token = made.token;
    shareId = made.id;

    const shared = await getSharedImpact(db, token, now);
    if (shared.state !== "ready") throw new Error(shared.state);
    expect(shared.orgName).toBe("Share A");
    expect(shared.filterText).toBe("Last 12 months · All change projects · Everyone");
    expect(shared.series.find((s) => s.kind === "survey")?.points.map((p) => p.value)).toEqual([3.4, 3.8]);
    // Talent reviews stay on the dashboard.
    expect(shared.series.some((s) => s.kind === "review")).toBe(false);

    const json = JSON.stringify(shared);
    for (const leak of ["Zelda", "P-90", "share.test", orgA, "/dashboard"]) expect(json).not.toContain(leak);

    // A new round after the link was made doesn't reach it.
    await round("Pulse", 4.4, new Date(now.getTime() + 1000));
    const again = await getSharedImpact(db, token, new Date(now.getTime() + 2 * DAY));
    if (again.state !== "ready") throw new Error(again.state);
    expect(again.series.find((s) => s.kind === "survey")?.points.map((p) => p.value)).toEqual([3.4, 3.8]);
  });

  it("counts visits at most once a minute, and lists links without hashes or figures", async () => {
    await getSharedImpact(db, token, new Date(now.getTime() + 2 * DAY + 10_000));
    await getSharedImpact(db, token, new Date(now.getTime() + 3 * DAY));
    const [listed] = await listImpactShares(db, orgA);
    expect(listed).toMatchObject({ id: shareId, label: "Leadership team", views: 3 });
    expect(Object.keys(listed)).not.toContain("tokenHash");
    expect(Object.keys(listed)).not.toContain("content");
    expect(await listImpactShares(db, orgB)).toEqual([]);
  });

  it("stops working when it expires or is turned off, and only its organization can turn it off", async () => {
    expect(await getSharedImpact(db, token, new Date(now.getTime() + 31 * DAY))).toEqual({ state: "unavailable" });
    expect(await getSharedImpact(db, "not-a-token")).toEqual({ state: "unavailable" });
    expect(await getSharedImpact(db, `${token.slice(0, -2)}xx`)).toEqual({ state: "unavailable" });
    expect(await turnOffImpactShare(db, orgB, shareId)).toEqual({ ok: false });
    expect(await turnOffImpactShare(db, orgA, shareId)).toEqual({ ok: true, label: "Leadership team" });
    expect(await turnOffImpactShare(db, orgA, shareId)).toEqual({ ok: false });
    expect(await getSharedImpact(db, token, now)).toEqual({ state: "unavailable" });
  });

  it("filters by a group using only rounds that showed it, and makes nothing for a group never shown", async () => {
    const [orgG] = await db.insert(organization).values({ name: "Share G" }).returning();
    try {
      const withGroup = (name: string, mean: number, shown: boolean) => {
        const r = ready(name, mean);
        (r.results as Record<string, unknown>).groups = [shown ? { name: "Sales", shown: true, scores: scores(mean) } : { name: "Sales", shown: false }];
        return r;
      };
      const [a] = await db.insert(assessment).values({ orgId: orgG.id, name: "G", status: "closed", frozenResults: withGroup("G", 3, true) as never, resultsFrozenAt: ago(200) }).returning();
      const [b] = await db.insert(assessment).values({ orgId: orgG.id, name: "G", status: "closed", frozenResults: withGroup("G", 3.5, false) as never, resultsFrozenAt: ago(100), parentAssessmentId: a.id }).returning();
      await db.insert(assessment).values({ orgId: orgG.id, name: "G", status: "closed", frozenResults: withGroup("G", 4, true) as never, resultsFrozenAt: ago(50), parentAssessmentId: b.id });
      const made = await createImpactShare(db, orgG.id, null, { ...input, group: "Sales" }, now);
      if (!made.ok) throw new Error(made.reason);
      const shared = await getSharedImpact(db, made.token, now);
      if (shared.state !== "ready") throw new Error(shared.state);
      expect(shared.series.map((s) => s.points.map((p) => p.value))).toEqual([[3, 4]]);
      expect(shared.hidden).toBe(1);
      expect(shared.filterText).toBe("Last 12 months · All change projects · Sales");
      expect(await createImpactShare(db, orgG.id, null, { ...input, group: "Nobody" }, now)).toEqual({ ok: false, reason: "nothing" });
    } finally {
      await db.delete(organization).where(inArray(organization.id, [orgG.id]));
    }
  });

  it("limits working links per organization", async () => {
    await db.insert(impactShare).values(
      Array.from({ length: 20 }, (_, i) => ({ orgId: orgA, tokenHash: `fill-${orgA}-${i}`, label: "Filler", filterText: "x", content: {}, expiresAt: new Date(now.getTime() + DAY) })),
    );
    expect(await createImpactShare(db, orgA, null, input, now)).toEqual({ ok: false, reason: "too-many" });
  });
});
