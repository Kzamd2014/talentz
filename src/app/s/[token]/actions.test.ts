import { beforeEach, describe, expect, it, vi } from "vitest";
import * as survey from "@/lib/data/survey";
import { DB, sessionMock } from "@/test/actions";
import { saveProgressAction, submitAction } from "./actions";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/survey", () => ({ saveProgress: vi.fn(), submitResponse: vi.fn() }));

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
    expect(await saveProgressAction("tok-1", answers)).toEqual({ ok: false, message: "This survey has closed, so your answers couldn't be saved." });
    submit.mockResolvedValue({ ok: false, reason: "used" });
    expect(await submitAction("tok-1", answers)).toEqual({ ok: false, done: true, message: "Answers from this link have already been sent." });
    submit.mockResolvedValue({ ok: false, reason: "invalid" });
    expect((await submitAction("bad", answers)).ok).toBe(false);
  });

  it("list unanswered statements in plain words", async () => {
    submit.mockResolvedValue({ ok: false, reason: "missing", missing: ["a", "b"] });
    expect(await submitAction("tok-1", {})).toEqual({
      ok: false,
      missing: ["a", "b"],
      message: "Please answer 2 more statements before sending. They're marked below.",
    });
  });
});
