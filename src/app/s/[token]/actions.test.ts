import { beforeEach, describe, expect, it, vi } from "vitest";
import * as survey from "@/lib/data/survey";
import { DB, sessionMock } from "@/test/actions";
import { saveProgressAction, submitAction } from "./actions";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/survey", () => ({ saveProgress: vi.fn(), submitResponse: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers({ "x-forwarded-for": "203.0.113.9" })) }));
vi.mock("@/lib/data/code-attempts", () => ({ codeEntryBlocked: vi.fn(async () => false), recordCodeTry: vi.fn() }));

const save = vi.mocked(survey.saveProgress);
const submit = vi.mocked(survey.submitResponse);
const answers = { "item-1": { rating: 4 } };

beforeEach(() => vi.clearAllMocks());

describe("survey actions (no sign-in: the private link is the only permission)", () => {
  it("check the link on every call and never ask who the respondent is", async () => {
    save.mockResolvedValue("saved");
    submit.mockResolvedValue({ ok: true });
    expect(await saveProgressAction("tok-1", answers)).toEqual({ ok: true });
    expect(save).toHaveBeenCalledWith(DB, "tok-1", answers);
    expect(await submitAction("tok-1", answers)).toEqual({ ok: true });
    expect(submit).toHaveBeenCalledWith(DB, "tok-1", answers);
    expect(sessionMock.getSignedInUser).not.toHaveBeenCalled();
    expect(sessionMock.requirePractitioner).not.toHaveBeenCalled();
  });

  it("explain a link that no longer works", async () => {
    save.mockResolvedValue("closed");
    expect(await saveProgressAction("tok-1", answers)).toEqual({ ok: false, reason: "closed", message: "This survey has closed, so your answers couldn't be saved." });
    submit.mockResolvedValue({ ok: false, reason: "used" });
    expect(await submitAction("tok-1", answers)).toEqual({ ok: false, done: true, reason: "used", message: "Answers from this link have already been sent." });
    submit.mockResolvedValue({ ok: false, reason: "invalid" });
    expect((await submitAction("bad", answers)).ok).toBe(false);
  });

  it("never let answers into the server log when the database fails", async () => {
    // Drizzle's own error repeats every value of the query, and Next.js logs what an action throws.
    const failed = () => new Error("Failed query: insert into draft_answer\nparams: invite-7,item-1,1,my manager shouts");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    save.mockRejectedValueOnce(failed());
    submit.mockRejectedValueOnce(failed());
    const { inspect } = await import("node:util");
    for (const run of [() => saveProgressAction("tok-1", answers), () => submitAction("tok-1", answers)]) {
      const thrown = await run().then(() => null, (e: unknown) => e);
      expect(thrown).toBeInstanceOf(Error);
      expect(inspect(thrown, { depth: 9 })).not.toMatch(/invite-7|shouts/);
    }
    expect(log).toHaveBeenCalledTimes(2);
    expect(inspect(log.mock.calls, { depth: 9 })).not.toMatch(/invite-7|shouts/);
    log.mockRestore();
  });

  it("list unanswered statements in plain words", async () => {
    submit.mockResolvedValue({ ok: false, reason: "missing", missing: ["a", "b"] });
    expect(await submitAction("tok-1", {})).toEqual({
      ok: false,
      reason: "missing",
      missing: ["a", "b"],
      message: "Please answer 2 more statements before sending. They're marked below.",
    });
  });
});

describe("survey actions with an access code", () => {
  it("count every use of a code against the address, and refuse a blocked address before looking up", async () => {
    const attempts = await import("@/lib/data/code-attempts");
    save.mockResolvedValue("invalid");
    await saveProgressAction("K7MQ2-XR4TB", answers);
    expect(attempts.recordCodeTry).toHaveBeenCalledWith(DB, "203.0.113.9", true);
    submit.mockResolvedValue({ ok: true });
    await submitAction("K7MQ2-XR4TB", answers);
    expect(attempts.recordCodeTry).toHaveBeenCalledWith(DB, "203.0.113.9", false);
    submit.mockClear();
    vi.mocked(attempts.codeEntryBlocked).mockResolvedValueOnce(true);
    expect(await submitAction("K7MQ2-XR4TB", answers)).toMatchObject({ ok: false, done: true });
    expect(submit).not.toHaveBeenCalled();
  });

  it("say nothing is saved part way for a code", async () => {
    save.mockResolvedValue("code");
    expect(await saveProgressAction("K7MQ2-XR4TB", answers)).toEqual({ ok: false, reason: "code", message: expect.stringMatching(/aren't saved part way/) });
  });

  it("leave private links alone", async () => {
    const attempts = await import("@/lib/data/code-attempts");
    save.mockResolvedValue("invalid");
    await saveProgressAction("tok-1", answers);
    expect(attempts.codeEntryBlocked).not.toHaveBeenCalled();
    expect(attempts.recordCodeTry).not.toHaveBeenCalled();
  });
});
