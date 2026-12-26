/**
 * Access codes against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI): one submission each, counts only, never tied to a name,
 * surveys only, withdrawn in bulk, deleted by retention, wrong tries limited.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vitest";
import { createDb } from "@/db";
import { assessment, draftAnswer, invite, organization, rateLimit, response } from "@/db/schema";
import type { Answers } from "@/lib/survey/answers";
import { addCodes, getCodeCounts, MAX_CODES_AT_ONCE, replaceUnusedCodes, withdrawUnusedCodes } from "./access-codes";
import { changeAssessmentStatus } from "./assessments";
import { createAssessment, listTemplates } from "./builder";
import { codeEntryBlocked, MAX_CODE_LOOKUPS, MAX_WRONG_CODES, recordCodeTry, recordWrongCode, WRONG_CODE_WINDOW_MS } from "./code-attempts";
import { getInviteCounts, listInvites } from "./invites";
import { createRerun } from "./reruns";
import { getResults } from "./results";
import { cleanUpOrganization } from "./retention";
import { getSurveySections, lookUpLink, saveProgress, submitResponse } from "./survey";

const hasDb = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;

describe.skipIf(!hasDb)("access codes (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  const ips: string[] = [];

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Codes A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Codes B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function survey(open = true) {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, `Codes ${crypto.randomUUID().slice(0, 4)}`))!;
    if (open) await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    return id;
  }

  async function fullAnswers(id: string) {
    const all: Answers = {};
    for (const i of (await getSurveySections(db, id)).flatMap((s) => s.items)) all[i.id] = i.type === "rating" ? { rating: 4 } : { comment: "Fine" };
    return all;
  }

  it("withdrawing codes leaves the group named in results, whether or not anyone in it answered", async () => {
    const id = await survey();
    await addCodes(db, orgA, id, 2, "Legal");
    const made = await addCodes(db, orgA, id, 10, "Ops");
    if (!made.ok) throw new Error("expected codes");
    const all = await fullAnswers(id);
    for (const code of made.codes) expect(await submitResponse(db, code, all)).toEqual({ ok: true });
    expect(await withdrawUnusedCodes(db, orgA, id)).toBe(2);
    const results = await getResults(db, orgA, id);
    expect(results.state === "ready" && results.groups.map((g) => [g.name, g.shown])).toEqual([["Legal", false], ["Ops", true]]);
    // The group's name is all that is kept: it isn't a code, and a second withdrawal finds nothing.
    expect(await getCodeCounts(db, orgA, id)).toEqual({ codes: 10, used: 10 });
    expect(await withdrawUnusedCodes(db, orgA, id)).toBe(0);
    await db.update(assessment).set({ status: "closed", resultsFrozenAt: new Date(Date.now() - 400 * DAY) }).where(eq(assessment.id, id));
    await cleanUpOrganization(db, orgA);
    expect(await getCodeCounts(db, orgA, id)).toEqual({ codes: 10, used: 10 });
  });

  it("makes codes that work once each, like private links, with only their hashes stored", async () => {
    const id = await survey();
    const made = await addCodes(db, orgA, id, 6, " Night shift ");
    if (!made.ok) throw new Error("expected codes");
    expect(made.codes).toHaveLength(6);
    const rows = await db.select().from(invite).where(eq(invite.assessmentId, id));
    expect(rows.every((r) => r.kind === "code" && r.email === "" && r.groupTag === "Night shift")).toBe(true);
    const stored = JSON.stringify(rows);
    for (const c of made.codes) {
      expect(stored).not.toContain(c);
      expect(stored).not.toContain(c.replace("-", ""));
    }

    const [first, second] = made.codes;
    // Typed in lower case without the dash still works.
    const typed = first.replace("-", "").toLowerCase();
    expect(await lookUpLink(db, typed)).toMatchObject({ state: "open", assessmentId: id, kind: "survey" });
    const all = await fullAnswers(id);
    // Nothing is saved part way for a code: whoever kept a list of who got which could read it.
    expect(await saveProgress(db, typed, all)).toBe("code");
    expect(await db.select().from(draftAnswer).where(inArray(draftAnswer.inviteId, rows.map((r) => r.id)))).toEqual([]);
    expect((await submitResponse(db, first, all)).ok).toBe(true);
    expect(await lookUpLink(db, first)).toEqual({ state: "used" });
    expect(await submitResponse(db, first, all)).toEqual({ ok: false, reason: "used" });
    // The response carries the batch's group, and nothing else about the code.
    const [r] = await db.select().from(response).where(eq(response.assessmentId, id));
    expect(r.groupTag).toBe("Night shift");
    expect(Object.keys(r)).not.toContain("inviteId");

    expect(await lookUpLink(db, second)).toMatchObject({ state: "open" });
    expect(await lookUpLink(db, "ABCDE-FGHJK")).toEqual({ state: "invalid" });
  });

  it("shows the practitioner counts only, and keeps codes out of the email list, links and reruns", async () => {
    const id = await survey();
    const made = await addCodes(db, orgA, id, 5);
    if (!made.ok) throw new Error("expected codes");
    expect(await submitResponse(db, made.codes[2], await fullAnswers(id))).toEqual({ ok: true });
    expect(await getCodeCounts(db, orgA, id)).toEqual({ codes: 5, used: 1 });
    expect(await listInvites(db, orgA, id)).toEqual([]);
    expect(await getInviteCounts(db, orgA, id)).toEqual({ invited: 0, sent: 0, responses: 1 });
    expect(await getCodeCounts(db, orgB, id)).toBeNull();
    expect(await addCodes(db, orgB, id, 1)).toEqual({ ok: false, reason: "not-found" });

    await changeAssessmentStatus(db, orgA, id, "close");
    const rerun = await createRerun(db, orgA, id);
    if (!rerun.ok) throw new Error("expected rerun");
    expect(await getCodeCounts(db, orgA, rerun.id)).toEqual({ codes: 0, used: 0 });
    // A rerun gets a fresh set; the old codes don't open it.
    const fresh = await addCodes(db, orgA, rerun.id, 2);
    expect(fresh.ok).toBe(true);
    expect(await lookUpLink(db, made.codes[0])).toEqual({ state: "closed" });
  });

  it("refuses 360s, closed surveys and silly numbers", async () => {
    const id = await survey();
    await db.update(assessment).set({ kind: "feedback_360" }).where(eq(assessment.id, id));
    expect(await addCodes(db, orgA, id, 5)).toEqual({ ok: false, reason: "feedback-360" });
    const other = await survey();
    for (const n of [0, -1, 1.5, MAX_CODES_AT_ONCE + 1, Number.NaN]) expect(await addCodes(db, orgA, other, n)).toEqual({ ok: false, reason: "bad-count" });
    await changeAssessmentStatus(db, orgA, other, "close");
    expect(await addCodes(db, orgA, other, 5)).toEqual({ ok: false, reason: "closed" });
  });

  it("works only once the survey is open", async () => {
    const id = await survey(false);
    const made = await addCodes(db, orgA, id, 1);
    if (!made.ok) throw new Error("expected codes");
    expect(await lookUpLink(db, made.codes[0])).toEqual({ state: "invalid" });
    await changeAssessmentStatus(db, orgA, id, "open");
    expect(await lookUpLink(db, made.codes[0])).toMatchObject({ state: "open" });
  });

  it("withdraws unused codes, and keeps used ones only to count", async () => {
    const id = await survey();
    const made = await addCodes(db, orgA, id, 4);
    if (!made.ok) throw new Error("expected codes");
    const all = await fullAnswers(id);
    expect((await submitResponse(db, made.codes[0], all)).ok).toBe(true);
    expect(await withdrawUnusedCodes(db, orgB, id)).toBeNull();
    expect(await withdrawUnusedCodes(db, orgA, id)).toBe(3);
    expect(await getCodeCounts(db, orgA, id)).toEqual({ codes: 1, used: 1 });
    for (const c of made.codes.slice(1)) expect(await lookUpLink(db, c)).toEqual({ state: "invalid" });
  });

  it("makes a new sheet for a lost one: unused codes stop working and the same number, group by group, are made again", async () => {
    const id = await survey();
    const night = await addCodes(db, orgA, id, 3, "Night");
    const day = await addCodes(db, orgA, id, 2);
    if (!night.ok || !day.ok) throw new Error("expected codes");
    expect((await submitResponse(db, night.codes[0], await fullAnswers(id))).ok).toBe(true);
    expect(await replaceUnusedCodes(db, orgB, id)).toEqual({ ok: false, reason: "not-found" });
    const fresh = await replaceUnusedCodes(db, orgA, id);
    if (!fresh.ok) throw new Error("expected a new sheet");
    expect(fresh.codes.map((c) => c.group).sort()).toEqual(["Night", "Night", null, null].sort());
    for (const c of [...night.codes.slice(1), ...day.codes]) expect(await lookUpLink(db, c)).toEqual({ state: "invalid" });
    for (const c of fresh.codes) expect(await lookUpLink(db, c.code)).toMatchObject({ state: "open" });
    expect(await getCodeCounts(db, orgA, id)).toEqual({ codes: 5, used: 1 });
    // Nothing unused left after everyone answers: nothing to replace.
    for (const c of fresh.codes) await submitResponse(db, c.code, await fullAnswers(id));
    expect(await replaceUnusedCodes(db, orgA, id)).toEqual({ ok: false, reason: "none" });
  });

  it("deletes code hashes with invite links after the survey closes", async () => {
    const id = await survey();
    const made = await addCodes(db, orgA, id, 3);
    if (!made.ok) throw new Error("expected codes");
    expect(await changeAssessmentStatus(db, orgA, id, "close")).toBe("ok");
    const closed = new Date("2026-01-10T12:00:00Z");
    await db.update(assessment).set({ resultsFrozenAt: closed }).where(eq(assessment.id, id));
    await cleanUpOrganization(db, orgA, new Date(closed.getTime() + 31 * DAY));
    const rows = await db.select({ tokenHash: invite.tokenHash }).from(invite).where(eq(invite.assessmentId, id));
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.tokenHash.startsWith("deleted-"))).toBe(true);
    expect(await getCodeCounts(db, orgA, id)).toEqual({ codes: 3, used: 0 });
  });

  it("blocks an address after 10 wrong codes, for 15 minutes", async () => {
    // Browser tests turn the limit off with AUTH_RATE_LIMIT=off; this test needs it on.
    const setting = process.env.AUTH_RATE_LIMIT;
    delete process.env.AUTH_RATE_LIMIT;
    onTestFinished(() => {
      if (setting !== undefined) process.env.AUTH_RATE_LIMIT = setting;
    });
    const ip = `203.0.113.${Math.floor(Math.random() * 250)}-${crypto.randomUUID()}`;
    ips.push(ip);
    const now = Date.now();
    for (let n = 0; n < MAX_WRONG_CODES - 1; n++) await recordWrongCode(db, ip, now);
    expect(await codeEntryBlocked(db, ip, now)).toBe(false);
    await recordWrongCode(db, ip, now);
    expect(await codeEntryBlocked(db, ip, now)).toBe(true);
    expect(await codeEntryBlocked(db, "198.51.100.7", now)).toBe(false);
    expect(await codeEntryBlocked(db, ip, now + WRONG_CODE_WINDOW_MS + 1)).toBe(false);
    // A new window starts from 1.
    await recordWrongCode(db, ip, now + WRONG_CODE_WINDOW_MS + 1);
    expect(await codeEntryBlocked(db, ip, now + WRONG_CODE_WINDOW_MS + 2)).toBe(false);
    // Right codes count too, at a higher limit, so nobody can check a whole stack of cards quickly.
    const other = `198.51.100.${crypto.randomUUID()}`;
    for (let n = 0; n < MAX_CODE_LOOKUPS - 1; n++) await recordCodeTry(db, other, false, now);
    expect(await codeEntryBlocked(db, other, now)).toBe(false);
    await recordCodeTry(db, other, false, now);
    expect(await codeEntryBlocked(db, other, now)).toBe(true);
    // The address itself is never stored.
    const stored = JSON.stringify(await db.select().from(rateLimit));
    expect(stored).not.toContain(ip);
    expect(stored).not.toContain(other);
  });
});
