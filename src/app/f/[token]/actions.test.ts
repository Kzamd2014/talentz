import { beforeEach, describe, expect, it, vi } from "vitest";
import * as feedback from "@/lib/data/feedback";
import { DB, form } from "@/test/actions";
import * as report from "@/lib/data/feedback-report";
import { addGoalFromLinkAction, saveSelfRatingAction, setReportSharingAction, submitSelfRatingAction, suggestRaterAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/feedback-report", () => ({ setReportSharing: vi.fn(), addGoalFromSubjectLink: vi.fn() }));
vi.mock("@/lib/data/feedback", () => ({ suggestRater: vi.fn(), saveSelfRating: vi.fn() }));

const m = vi.mocked(feedback);
const TOKEN = "t".repeat(43);

beforeEach(() => vi.clearAllMocks());

describe("suggestRaterAction", () => {
  it("checks the email and group before anything else", async () => {
    expect(await suggestRaterAction(TOKEN, {}, form({ email: "nope", group: "boss-ish" }))).toEqual({
      fieldErrors: { email: expect.any(String), group: expect.any(String) },
    });
    expect(m.suggestRater).not.toHaveBeenCalled();
  });

  it("passes the suggestion on with the link, and answers the same whether or not they were invited", async () => {
    m.suggestRater.mockResolvedValue("ok");
    const result = await suggestRaterAction(TOKEN, {}, form({ email: " Sam@Acme.test ", group: "manager" }));
    expect(m.suggestRater).toHaveBeenCalledWith(DB, TOKEN, { email: "sam@acme.test", group: "manager" });
    expect(result).toEqual({ message: expect.stringContaining("sam@acme.test"), saved: 1 });
  });

  it("explains a dead link, a closed 360 and the person's own email", async () => {
    m.suggestRater.mockResolvedValue("invalid");
    expect((await suggestRaterAction(TOKEN, {}, form({ email: "a@b.test", group: "peer" }))).error).toMatch(/no longer works/);
    m.suggestRater.mockResolvedValue("closed");
    expect((await suggestRaterAction(TOKEN, {}, form({ email: "a@b.test", group: "peer" }))).error).toMatch(/closed/);
    m.suggestRater.mockResolvedValue("self");
    expect((await suggestRaterAction(TOKEN, {}, form({ email: "a@b.test", group: "peer" }))).fieldErrors?.email).toMatch(/own email/);
  });
});

describe("self-rating actions", () => {
  it("saves drafts without asking for every statement, and sends with the check", async () => {
    m.saveSelfRating.mockResolvedValue({ ok: true });
    expect(await saveSelfRatingAction(TOKEN, { a: { rating: 3 } })).toEqual({ ok: true });
    expect(m.saveSelfRating).toHaveBeenLastCalledWith(DB, TOKEN, { a: { rating: 3 } }, false);
    expect(await submitSelfRatingAction(TOKEN, { a: { rating: 3 } })).toEqual({ ok: true });
    expect(m.saveSelfRating).toHaveBeenLastCalledWith(DB, TOKEN, { a: { rating: 3 } }, true);
  });

  it("lists missing statements and stops on a dead link or a closed 360", async () => {
    m.saveSelfRating.mockResolvedValue({ ok: false, reason: "missing", missing: ["x", "y"] });
    expect(await submitSelfRatingAction(TOKEN, {})).toEqual({ ok: false, missing: ["x", "y"], message: expect.stringContaining("2 more") });
    m.saveSelfRating.mockResolvedValue({ ok: false, reason: "closed" });
    expect(await submitSelfRatingAction(TOKEN, {})).toMatchObject({ ok: false, done: true, message: expect.stringMatching(/closed/) });
    m.saveSelfRating.mockResolvedValue({ ok: false, reason: "invalid" });
    expect(await saveSelfRatingAction(TOKEN, {})).toEqual({ ok: false, message: expect.stringMatching(/no longer works/) });
  });
});

describe("report actions on the person's link", () => {
  it("turns sharing on and off only through the link", async () => {
    vi.mocked(report.setReportSharing).mockResolvedValue("ok");
    expect(await setReportSharingAction(TOKEN, true)).toMatchObject({ shared: true });
    expect(report.setReportSharing).toHaveBeenLastCalledWith(DB, TOKEN, true);
    expect(await setReportSharingAction(TOKEN, "yes" as unknown as boolean)).toMatchObject({ shared: false });
    expect(report.setReportSharing).toHaveBeenLastCalledWith(DB, TOKEN, false);
    vi.mocked(report.setReportSharing).mockResolvedValue("invalid");
    expect(await setReportSharingAction(TOKEN, true)).toEqual({ error: expect.stringMatching(/no longer works/) });
  });

  it("adds a goal to an open plan, and explains when there is none", async () => {
    vi.mocked(report.addGoalFromSubjectLink).mockResolvedValue({ ok: true, added: true });
    expect(await addGoalFromLinkAction(TOKEN, "c1")).toEqual({ message: expect.stringContaining("Added") });
    vi.mocked(report.addGoalFromSubjectLink).mockResolvedValue({ ok: false, reason: "no-plan" });
    expect(await addGoalFromLinkAction(TOKEN, "c1")).toEqual({ error: expect.stringContaining("no open development plan") });
  });
});
