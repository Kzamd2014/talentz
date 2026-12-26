/**
 * Invites and private links against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, invite, organization } from "@/db/schema";
import { parsePeople } from "@/lib/invites/parse";
import { hashToken } from "@/lib/invites/token";
import { changeAssessmentStatus, deleteDraftAssessment, getAssessment, setCloseDate } from "./assessments";
import { withdrawUnusedCodes } from "./access-codes";
import { createAssessment } from "./builder";
import {
  addInvites,
  getInviteCounts,
  groupsTooSmall,
  inviteTotals,
  issueFirstLinks,
  issueReminderLinks,
  listInvites,
  removeUnsentInvite,
} from "./invites";
import { lookUpLink } from "./survey";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("invites and private links (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  async function newOpenAssessment(org = orgA) {
    const id = (await createAssessment(db, org, null, "Links test"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    return id;
  }

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Invites A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Invites B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("counts people and sent links per survey, in this organization only", async () => {
    const id = await newOpenAssessment();
    const empty = await newOpenAssessment();
    await addInvites(db, orgA, id, parsePeople("kim@example.com\nlee@example.com").people);
    await db.update(invite).set({ sentAt: new Date() }).where(eq(invite.email, "kim@example.com"));
    await db.insert(invite).values({ assessmentId: id, kind: "code", email: "", tokenHash: hashToken(`code-${id}`) });
    const totals = await inviteTotals(db, orgA, [id, empty]);
    expect(totals.get(id)).toEqual({ invited: 3, sent: 2 });
    expect(totals.has(empty)).toBe(false);
    expect((await inviteTotals(db, orgB, [id])).size).toBe(0);
    expect((await inviteTotals(db, orgA, [])).size).toBe(0);
  });

  it("names groups too small for their own results, counting access codes, and only in a draft", async () => {
    const id = (await createAssessment(db, orgA, null, "Small groups"))!;
    const four = ["a", "b", "c", "d"].map((n) => `${n}@example.com, Sales`);
    const five = ["e", "f", "g", "h", "i"].map((n) => `${n}@example.com, Ops`);
    await addInvites(db, orgA, id, parsePeople([...four, ...five, "z@example.com"].join("\n")).people);
    expect(await groupsTooSmall(db, orgA, id)).toEqual([{ name: "Sales", people: 4 }]);
    expect(await groupsTooSmall(db, orgB, id)).toEqual([]);
    await db.insert(invite).values({ assessmentId: id, kind: "code", email: "", groupTag: "Sales", tokenHash: hashToken(`sales-${id}`) });
    expect(await groupsTooSmall(db, orgA, id)).toEqual([]);
  });

  it("says nothing about group sizes once open: withdrawn codes would leave the count of people who answered", async () => {
    const id = await newOpenAssessment();
    const code = (n: number, used: boolean) => ({ assessmentId: id, kind: "code" as const, email: "", groupTag: "Night", used, tokenHash: hashToken(`night-${n}-${id}`) });
    await db.insert(invite).values([code(1, true), code(2, true), code(3, false), code(4, false)]);
    expect(await withdrawUnusedCodes(db, orgA, id)).toBe(2);
    expect(await groupsTooSmall(db, orgA, id)).toEqual([]);
    // The row left behind for the withdrawn codes isn't a person.
    expect((await inviteTotals(db, orgA, [id])).get(id)).toEqual({ invited: 2, sent: 2 });
  });

  it("deletes a draft with its people, and nothing that has opened or opens by itself", async () => {
    const draft = (await createAssessment(db, orgA, null, "Mistake"))!;
    await addInvites(db, orgA, draft, parsePeople("kim@example.com").people);
    expect(await deleteDraftAssessment(db, orgB, draft)).toBeNull();
    await db.update(assessment).set({ opensOn: "2037-01-01" }).where(eq(assessment.id, draft));
    expect(await deleteDraftAssessment(db, orgA, draft)).toBeNull();
    await db.update(assessment).set({ opensOn: null }).where(eq(assessment.id, draft));
    expect(await deleteDraftAssessment(db, orgA, draft)).toEqual({ name: "Mistake", kind: "survey" });
    expect(await getAssessment(db, orgA, draft)).toBeNull();
    expect(await db.$count(invite, eq(invite.assessmentId, draft))).toBe(0);
    const open = await newOpenAssessment();
    expect(await deleteDraftAssessment(db, orgA, open)).toBeNull();
  });

  it("adds people and reports ones already invited", async () => {
    const id = await newOpenAssessment();
    const first = await addInvites(db, orgA, id, parsePeople("kim@example.com, Sales\nlee@example.com").people);
    expect(first).toEqual({ ok: true, added: 2, alreadyInvited: [] });
    const second = await addInvites(db, orgA, id, parsePeople("KIM@example.com\nsam@example.com").people);
    expect(second).toEqual({ ok: true, added: 1, alreadyInvited: ["kim@example.com"] });
    const list = (await listInvites(db, orgA, id))!;
    expect(list.map((i) => [i.email, i.group])).toEqual([
      ["kim@example.com", "Sales"],
      ["lee@example.com", null],
      ["sam@example.com", null],
    ]);
  });

  it("stores only a hash of each token, never the link itself", async () => {
    const id = await newOpenAssessment();
    await addInvites(db, orgA, id, parsePeople("a@example.com\nb@example.com").people);
    const issued = await issueFirstLinks(db, orgA, id);
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    expect(issued.links).toHaveLength(2);
    expect(new Set(issued.links.map((l) => l.token)).size).toBe(2);

    const rows = await db.select().from(invite).where(eq(invite.assessmentId, id));
    const stored = JSON.stringify(rows);
    for (const link of issued.links) {
      expect(stored).not.toContain(link.token);
      const row = rows.find((r) => r.email === link.email)!;
      expect(row.tokenHash).toBe(hashToken(link.token));
      expect(row.sentAt).not.toBeNull();
    }
    // Links are only issued once; nobody is left unsent.
    const again = await issueFirstLinks(db, orgA, id);
    expect(again.ok && again.links).toEqual([]);
  });

  it("links work while open and show closed after closing or after the close date", async () => {
    const id = await newOpenAssessment();
    await addInvites(db, orgA, id, parsePeople("c@example.com").people);
    const issued = await issueFirstLinks(db, orgA, id);
    const token = issued.ok ? issued.links[0].token : "";
    expect((await lookUpLink(db, token)).state).toBe("open");
    expect((await lookUpLink(db, "x".repeat(43))).state).toBe("invalid");
    expect((await lookUpLink(db, "not a token")).state).toBe("invalid");

    expect(await changeAssessmentStatus(db, orgA, id, "close")).toBe("ok");
    expect((await lookUpLink(db, token)).state).toBe("closed");
    expect(await changeAssessmentStatus(db, orgA, id, "reopen")).toBe("ok");
    expect((await lookUpLink(db, token)).state).toBe("open");

    await setCloseDate(db, orgA, id, new Date(Date.now() + 60_000));
    expect((await lookUpLink(db, token, new Date(Date.now() + 120_000))).state).toBe("closed");
  });

  it("only sends links while open", async () => {
    const id = (await createAssessment(db, orgA, null, "Draft one"))!;
    await addInvites(db, orgA, id, parsePeople("d@example.com").people);
    expect(await issueFirstLinks(db, orgA, id)).toEqual({ ok: false, reason: "not-open" });
  });

  it("reminds only people who haven't answered, with fresh links", async () => {
    const id = await newOpenAssessment();
    await addInvites(db, orgA, id, parsePeople("e@example.com\nf@example.com\ng@example.com").people);
    const first = await issueFirstLinks(db, orgA, id);
    if (!first.ok) throw new Error("expected links");
    // e@ has answered.
    await db.update(invite).set({ used: true }).where(eq(invite.email, "e@example.com"));

    const reminder = await issueReminderLinks(db, orgA, id);
    if (!reminder.ok) throw new Error("expected links");
    expect(reminder.links.map((l) => l.email).sort()).toEqual(["f@example.com", "g@example.com"]);

    const oldF = first.links.find((l) => l.email === "f@example.com")!.token;
    const newF = reminder.links.find((l) => l.email === "f@example.com")!.token;
    expect((await lookUpLink(db, oldF)).state).toBe("invalid");
    expect((await lookUpLink(db, newF)).state).toBe("open");
    const oldE = first.links.find((l) => l.email === "e@example.com")!.token;
    expect((await lookUpLink(db, oldE)).state).toBe("used");
  });

  it("never tells the practitioner who has answered", async () => {
    const id = await newOpenAssessment();
    await addInvites(db, orgA, id, parsePeople("h@example.com").people);
    const list = (await listInvites(db, orgA, id))!;
    expect(Object.keys(list[0]).sort()).toEqual(["email", "group", "id", "sent"]);
    expect(await getInviteCounts(db, orgA, id)).toEqual({ invited: 1, sent: 0, responses: 0 });
  });

  it("only removes people who haven't been sent a link", async () => {
    const id = await newOpenAssessment();
    await addInvites(db, orgA, id, parsePeople("i@example.com\nj@example.com").people);
    const [i] = (await listInvites(db, orgA, id))!;
    expect(await removeUnsentInvite(db, orgA, id, i.id)).toBe(true);
    await issueFirstLinks(db, orgA, id);
    const [j] = (await listInvites(db, orgA, id))!;
    expect(await removeUnsentInvite(db, orgA, id, j.id)).toBe(false);
  });

  it("keeps organizations apart", async () => {
    const id = await newOpenAssessment(orgB);
    await addInvites(db, orgB, id, parsePeople("k@example.com").people);
    expect(await listInvites(db, orgA, id)).toBeNull();
    expect(await addInvites(db, orgA, id, parsePeople("x@example.com").people)).toEqual({ ok: false, reason: "not-found" });
    expect(await issueFirstLinks(db, orgA, id)).toEqual({ ok: false, reason: "not-found" });
    expect(await issueReminderLinks(db, orgA, id)).toEqual({ ok: false, reason: "not-found" });
    expect(await getInviteCounts(db, orgA, id)).toBeNull();
    expect(await changeAssessmentStatus(db, orgA, id, "close")).toBe("not-found");
    expect(await setCloseDate(db, orgA, id, null)).toBe("not-found");
  });

  it("won't open an assessment with no questions", async () => {
    const id = (await createAssessment(db, orgA, null, "Empty"))!;
    expect(await changeAssessmentStatus(db, orgA, id, "open")).toBe("no-questions");
  });
});
