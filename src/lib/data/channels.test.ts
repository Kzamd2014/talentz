/**
 * Slack/Teams channel messages against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI): addresses stored encrypted and shown
 * masked, team messages only for surveys with reminders on, practitioner
 * notices once per close, failures noted, nothing in the demo.
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { createDb } from "@/db";
import { activity, assessment, organization, response, person } from "@/db/schema";
import { addCodes } from "./access-codes";
import { createAssessment, listTemplates } from "./builder";
import {
  getChannelSettings,
  postCheckInsNotice,
  postClosedNotice,
  postTeamMessage,
  previewTeamMessage,
  resetChannelNotices,
  runChannelNotices,
  saveChannelSettings,
  sendTestMessage,
  setChannelReminders,
} from "./channels";

const hasDb = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;
const SLACK_TEAM = "https://hooks.slack.com/services/T000/B000/teamsecretabcd";
const SLACK_PRACT = "https://hooks.slack.com/services/T000/B001/practsecretwxyz";

describe.skipIf(!hasDb)("channel messages (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Channels A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Channels B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function survey(org = orgA, name = `Pulse ${crypto.randomUUID().slice(0, 4)}`) {
    const pulse = (await listTemplates(db, org)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, org, pulse.id, name))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    return id;
  }

  function recorder(ok = true) {
    const posts: { kind: string; address: string; text: string }[] = [];
    const poster = vi.fn(async (kind: "slack" | "teams", address: string, text: string) => {
      posts.push({ kind, address, text });
      return ok ? ({ ok: true } as const) : ({ ok: false, error: "500" } as const);
    });
    return { posts, poster };
  }

  async function connect(org = orgA) {
    expect(await saveChannelSettings(db, org, { kind: "slack", team: SLACK_TEAM, practitioners: SLACK_PRACT })).toEqual({ ok: true });
  }

  it("stores webhook addresses encrypted and shows them masked", async () => {
    await connect();
    const [row] = await db.select().from(organization).where(eq(organization.id, orgA));
    expect(JSON.stringify(row)).not.toContain("teamsecret");
    expect(JSON.stringify(row)).not.toContain("practsecret");
    const view = await getChannelSettings(db, orgA);
    expect(view?.kind).toBe("slack");
    expect(view?.team).toMatch(/^hooks\.slack\.com\/…abcd$/);
    expect(view?.practitioners).toMatch(/…wxyz$/);
    expect(JSON.stringify(view)).not.toContain("teamsecret");
    // A blank field keeps the saved address.
    expect(await saveChannelSettings(db, orgA, { kind: "slack", team: "", practitioners: "" })).toEqual({ ok: true });
    expect((await getChannelSettings(db, orgA))?.team).toMatch(/abcd$/);
  });

  it("refuses addresses that aren't Slack or Teams webhooks", async () => {
    const bad = await saveChannelSettings(db, orgB, { kind: "slack", team: "https://evil.test/hook", practitioners: "http://hooks.slack.com/x" });
    expect(bad).toMatchObject({ ok: false, errors: { team: expect.any(String), practitioners: expect.any(String) } });
    expect(await saveChannelSettings(db, orgB, { kind: "discord", team: "", practitioners: "" })).toMatchObject({ ok: false });
    // Switching to Teams with a saved Slack address asks for a new one.
    await connect(orgB);
    expect(await saveChannelSettings(db, orgB, { kind: "teams", team: "", practitioners: "" })).toMatchObject({ ok: false });
    expect(await saveChannelSettings(db, orgB, { kind: "none", team: "", practitioners: "" })).toEqual({ ok: true });
    expect(await getChannelSettings(db, orgB)).toEqual({ kind: null, team: null, practitioners: null });
    expect(await saveChannelSettings(db, crypto.randomUUID(), { kind: "none", team: "", practitioners: "" })).toBeNull();
  });

  it("posts team messages only for surveys with reminders on, without a link, code or figure", async () => {
    await connect();
    const id = await survey(orgA, "Spring pulse");
    const { posts, poster } = recorder();
    expect(await postTeamMessage(db, orgA, id, "opening", "UTC", poster)).toBeNull();
    expect(posts).toHaveLength(0);
    expect(await setChannelReminders(db, orgB, id, true)).toBe(false); // another organization's survey
    expect(await setChannelReminders(db, orgA, id, true)).toBe(true);
    expect(await postTeamMessage(db, orgA, id, "opening", "UTC", poster)).toEqual({ ok: true });
    expect(posts).toHaveLength(1);
    expect(posts[0].address).toBe(SLACK_TEAM);
    expect(posts[0].text).toContain('"Spring pulse" is now open');
    expect(posts[0].text).not.toMatch(/https?:|\/s\/|@/);
    expect(await previewTeamMessage(db, orgA, id, "reminder")).toMatch(/^A reminder: "Spring pulse"/);
    expect(await previewTeamMessage(db, orgB, id, "reminder")).toBeNull();
    // Another organization can't post about it.
    expect(await postTeamMessage(db, orgB, id, "opening", "UTC", poster)).toBeNull();
  });

  it("notes a failed post in the activity record and carries on", async () => {
    const { poster } = recorder(false);
    expect(await sendTestMessage(db, orgA, "team", poster)).toMatchObject({ ok: false });
    const throwing = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await sendTestMessage(db, orgA, "practitioners", throwing)).toMatchObject({ ok: false, error: "network down" });
    const rows = await db
      .select()
      .from(activity)
      .where(and(eq(activity.organizationId, orgA), eq(activity.action, "channel_post_failed")));
    expect(rows.map((r) => r.subject).sort()).toEqual(["practitioners' channel", "team channel"]);
    expect(rows.every((r) => r.actorEmail === "Talentz" && r.userId === null)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("teamsecret");
  });

  it("tells practitioners once, on the first close, whether results are ready (the 5-response floor)", async () => {
    const id = await survey(orgA, "Autumn pulse");
    const { posts, poster } = recorder();
    const answered = (n: number) => Array.from({ length: n }, () => ({ assessmentId: id, submittedOn: "2026-12-01" }));
    await db.insert(response).values(answered(4));
    expect(await postClosedNotice(db, orgA, id, poster)).toEqual({ ok: true });
    expect(await postClosedNotice(db, orgA, id, poster)).toBeNull();
    expect(posts).toHaveLength(1);
    expect(posts[0].address).toBe(SLACK_PRACT);
    expect(posts[0].text).toBe('"Autumn pulse" has closed. It had too few responses for results.');
    // A reopen and close again says nothing new, so it can't show when the 5th response came in.
    await resetChannelNotices(db, orgA, id);
    await db.insert(response).values(answered(1));
    expect(await postClosedNotice(db, orgA, id, poster)).toBeNull();
    expect(posts).toHaveLength(1);

    const five = await survey(orgA, "Winter pulse");
    await db.insert(response).values(Array.from({ length: 5 }, () => ({ assessmentId: five, submittedOn: "2026-12-01" })));
    await postClosedNotice(db, orgA, five, poster);
    expect(posts[1].text).toBe('"Winter pulse" has closed and its results are ready in Talentz.');
  });

  it("never posts a real access code typed into a survey's name, in any form", async () => {
    const id = await survey(orgA, "Code pulse");
    const made = await addCodes(db, orgA, id, 20);
    if (!made.ok) throw new Error("expected codes");
    // A code with no digits looks like a word to the plain check, so pick one if there is one.
    const code = made.codes.find((c) => !/\d/.test(c)) ?? made.codes[0];
    await setChannelReminders(db, orgA, id, true);
    const { posts, poster } = recorder();
    for (const written of [code.toLowerCase(), code.replace("-", ""), code.replace("-", " - "), `${code.slice(0, 2)} ${code.slice(2)}`]) {
      await db.update(assessment).set({ name: `Pulse (test ${written})` }).where(eq(assessment.id, id));
      await postTeamMessage(db, orgA, id, "opening", "UTC", poster);
      expect(await previewTeamMessage(db, orgA, id, "opening")).toMatch(/: "a survey" is now open/);
    }
    const raw = code.replace("-", "");
    for (const p of posts) expect(p.text.toUpperCase().replace(/[^A-Z0-9]/g, "")).not.toContain(raw);
    expect(posts).toHaveLength(4);
  });

  it("takes people's names out of a survey's name before posting", async () => {
    await db.insert(person).values({ orgId: orgA, name: "Jordan Lee", email: `jl-${crypto.randomUUID()}@channels.test`, code: `P-${crypto.randomUUID().slice(0, 6)}` });
    const id = await survey(orgA, "Pulse for Jordan Lee's team");
    expect(await previewTeamMessage(db, orgA, id, "opening")).toContain('"Pulse for someone someone\'s team"');
    expect(await previewTeamMessage(db, orgA, id, "opening")).not.toMatch(/Jordan|Lee/);
  });

  it("counts check-ins without names, and posts nothing for none", async () => {
    const { posts, poster } = recorder();
    expect(await postCheckInsNotice(db, orgA, 0, poster)).toBeNull();
    await postCheckInsNotice(db, orgA, 2, poster);
    expect(posts.map((p) => p.text)).toEqual(["Development plan check-ins are due in the next week. See Plans in Talentz."]);
  });

  it("runs closing-soon and closed notices once each, only for recent surveys", async () => {
    const now = new Date();
    const soon = await survey(orgA, "Closing soon pulse");
    await setChannelReminders(db, orgA, soon, true);
    await db.update(assessment).set({ closeAt: new Date(now.getTime() + DAY / 2) }).where(eq(assessment.id, soon));
    const noReminders = await survey(orgA, "Quiet pulse");
    await db.update(assessment).set({ closeAt: new Date(now.getTime() + DAY / 2) }).where(eq(assessment.id, noReminders));
    const passed = await survey(orgA, "Passed pulse");
    await db.update(assessment).set({ closeAt: new Date(now.getTime() - DAY / 2) }).where(eq(assessment.id, passed));
    const old = await survey(orgA, "Old pulse");
    await db.update(assessment).set({ status: "closed", resultsFrozenAt: new Date(now.getTime() - 10 * DAY) }).where(eq(assessment.id, old));

    const { posts, poster } = recorder();
    await runChannelNotices(db, now, poster);
    const texts = posts.map((p) => p.text);
    expect(texts.some((t) => t.startsWith('"Closing soon pulse" closes soon.'))).toBe(true);
    expect(texts.some((t) => t.includes("Quiet pulse"))).toBe(false);
    expect(texts).toContain('"Passed pulse" has closed. It had too few responses for results.');
    expect(texts.some((t) => t.includes("Old pulse"))).toBe(false);

    const before = posts.length;
    await runChannelNotices(db, now, poster);
    expect(posts.length).toBe(before);
  });

  it("posts nothing in the demo", async () => {
    const previous = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "on";
    onTestFinished(() => {
      if (previous === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = previous;
    });
    const { posts, poster } = recorder();
    expect(await sendTestMessage(db, orgA, "team", poster)).toBeNull();
    expect(await runChannelNotices(db, new Date(), poster)).toEqual({ closingSoon: 0, closed: 0 });
    expect(posts).toHaveLength(0);
  });
});
