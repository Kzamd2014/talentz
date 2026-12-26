/** Sending links a few at a time, against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { inspect } from "node:util";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { assessment, invite, organization } from "@/db/schema";
import { encryptSecret } from "@/lib/ai/crypto";
import type { Email } from "@/lib/email";
import { hashToken } from "@/lib/invites/token";
import { createAssessment, listTemplates } from "./builder";
import { addInvites } from "./invites";
import { sendFirstLinks, sendReminders } from "./send-links";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("sending links (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let org = "";
  const later = () => Date.now() + 60_000;

  beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    [{ id: org }] = await db.insert(organization).values({ name: "Sending" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(eq(organization.id, org));
    await client.end();
  });

  async function survey(people: number) {
    const pulse = (await listTemplates(db, org)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, org, pulse.id, "Sending"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await addInvites(db, org, id, Array.from({ length: people }, (_, n) => ({ email: `s${n}@acme.test`, group: null, line: n + 1 })));
    return id;
  }
  const list = (id: string) => db.select().from(invite).where(eq(invite.assessmentId, id));
  const tokenIn = (e: Email) => e.text.match(/\/s\/([\w-]{43})/)![1];

  it("stops at the time limit, leaves the rest unsent and carries on where it stopped", async () => {
    const id = await survey(12);
    const got: Email[] = [];
    const send = async (e: Email) => void got.push(e);
    // The limit has passed already, so one small set goes.
    expect(await sendFirstLinks(db, org, id, { orgName: "Acme", stopAt: 0, send })).toEqual({ ok: true, sent: 5, failed: 0, left: 7, stopped: false });
    expect((await list(id)).filter((i) => i.sentAt)).toHaveLength(5);
    expect(await sendFirstLinks(db, org, id, { orgName: "Acme", stopAt: later(), send })).toEqual({ ok: true, sent: 7, failed: 0, left: 0, stopped: false });
    expect(new Set(got.map((e) => e.to)).size).toBe(12);
    // Every link that went out works.
    expect(new Set((await list(id)).map((i) => i.tokenHash))).toEqual(new Set(got.map((e) => hashToken(tokenIn(e)))));
  });

  it("puts people whose email failed back to not sent, and gives up when nothing gets through", async () => {
    const id = await survey(12);
    const send = async (e: Email) => {
      if (e.to === "s3@acme.test") throw new Error("no such mailbox");
    };
    expect(await sendFirstLinks(db, org, id, { orgName: "Acme", stopAt: later(), send })).toEqual({ ok: true, sent: 11, failed: 1, left: 0, stopped: false });
    expect((await list(id)).filter((i) => !i.sentAt).map((i) => i.email)).toEqual(["s3@acme.test"]);

    const down = await survey(30);
    const fail = vi.fn(async () => Promise.reject(new Error("smtp down")));
    expect(await sendFirstLinks(db, org, down, { orgName: "Acme", stopAt: later(), send: fail })).toEqual({ ok: true, sent: 0, failed: 10, left: 20, stopped: true });
    expect(fail).toHaveBeenCalledTimes(10);
    expect((await list(down)).every((i) => !i.sentAt)).toBe(true);
  });

  it("reminds each person who hasn't answered once, over several runs, and never says who", async () => {
    const id = await survey(13);
    await sendFirstLinks(db, org, id, { orgName: "Acme", stopAt: later(), send: async () => {} });
    await db.update(invite).set({ used: true }).where(eq(invite.email, "s1@acme.test"));
    const before = await list(id);
    const got: string[] = [];
    const send = async (e: Email) => {
      if (e.to === "s2@acme.test") throw new Error("mailbox full");
      got.push(e.to);
    };
    const totals = { sent: 0, failed: 0, runs: 0 };
    let from: string | undefined;
    for (;;) {
      const r = await sendReminders(db, org, id, { orgName: "Acme", stopAt: 0, send, from });
      if (!r.ok) throw new Error(r.reason);
      totals.sent += r.sent;
      totals.failed += r.failed;
      totals.runs++;
      from = r.next;
      if (!r.left) break;
      expect(r.next).not.toMatch(/[0-9a-f]{64}/);
      for (const i of before) expect(r.next).not.toContain(i.id);
    }
    expect(totals).toEqual({ sent: 11, failed: 1, runs: 3 });
    expect(got).toHaveLength(11);
    expect(new Set(got).size).toBe(11);
    expect(got).not.toContain("s1@acme.test");
    // The one whose reminder failed can still use the link they had.
    const hash = (rows: typeof before, email: string) => rows.find((i) => i.email === email)!.tokenHash;
    const after = await list(id);
    expect(hash(after, "s2@acme.test")).toBe(hash(before, "s2@acme.test"));
    expect(hash(after, "s5@acme.test")).not.toBe(hash(before, "s5@acme.test"));
  });

  it("never writes an address to the server log when an email fails: it would show who hasn't answered", async () => {
    const id = await survey(5);
    await sendFirstLinks(db, org, id, { orgName: "Acme", stopAt: later(), send: async () => {} });
    vi.mocked(console.error).mockClear();
    const send = async (e: Email) => {
      throw Object.assign(new Error(`550 no mailbox ${e.to}`), { rejected: [e.to] });
    };
    expect(await sendReminders(db, org, id, { orgName: "Acme", stopAt: 0, send })).toMatchObject({ sent: 0, failed: 5 });
    expect(console.error).toHaveBeenCalled();
    expect(inspect(vi.mocked(console.error).mock.calls, { depth: 9 })).not.toContain("acme.test");
  });

  it("refuses a place from another survey, or one that was made up", async () => {
    const [one, two] = [await survey(6), await survey(6)];
    for (const id of [one, two]) await sendFirstLinks(db, org, id, { orgName: "Acme", stopAt: later(), send: async () => {} });
    const send = vi.fn(async () => {});
    const r = await sendReminders(db, org, one, { orgName: "Acme", stopAt: 0, send });
    if (!r.ok) throw new Error(r.reason);
    send.mockClear();
    expect(await sendReminders(db, org, two, { orgName: "Acme", stopAt: later(), send, from: r.next })).toEqual({ ok: false, reason: "too-late" });
    expect(await sendReminders(db, org, one, { orgName: "Acme", stopAt: later(), send, from: "x" })).toEqual({ ok: false, reason: "too-late" });
    // Another value sealed with the same key is not a place.
    expect(await sendReminders(db, org, one, { orgName: "Acme", stopAt: later(), send, from: encryptSecret("a-secret-key") })).toEqual({ ok: false, reason: "too-late" });
    expect(send).not.toHaveBeenCalled();
  });

  it("can't be used to watch someone: a saved place leaves out anyone added later, and stops working", async () => {
    const id = await survey(8);
    const silent = { orgName: "Acme", send: async () => {} };
    await sendFirstLinks(db, org, id, { ...silent, stopAt: later() });
    const first = await sendReminders(db, org, id, { ...silent, stopAt: 0 });
    if (!first.ok) throw new Error(first.reason);
    expect(first.left).toBe(3);
    // Enough new people that some would fall after the saved place.
    await addInvites(db, org, id, Array.from({ length: 40 }, (_, n) => ({ email: `new${n}@acme.test`, group: null, line: n + 1 })));
    await sendFirstLinks(db, org, id, { ...silent, stopAt: later() });
    const got: string[] = [];
    const again = () => sendReminders(db, org, id, { orgName: "Acme", stopAt: 0, send: async (e) => void got.push(e.to), from: first.next });
    expect(await again()).toEqual({ ok: true, sent: 3, failed: 0, left: 0, stopped: false });
    expect(got.filter((to) => to.startsWith("new"))).toEqual([]);

    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60_000);
    try {
      expect(await again()).toEqual({ ok: false, reason: "too-late" });
    } finally {
      vi.mocked(Date.now).mockRestore();
    }
  });
});
