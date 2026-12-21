import { beforeEach, describe, expect, it, vi } from "vitest";
import * as attempts from "@/lib/data/code-attempts";
import * as survey from "@/lib/data/survey";
import { DB, expectRedirect, form, sessionMock } from "@/test/actions";
import { enterCodeAction } from "./actions";
import { TOO_MANY_TRIES } from "./messages";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers({ "x-forwarded-for": "203.0.113.9" })) }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/survey", () => ({ lookUpLink: vi.fn() }));
vi.mock("@/lib/data/code-attempts", () => ({ codeEntryBlocked: vi.fn(async () => false), recordCodeTry: vi.fn() }));

const look = vi.mocked(survey.lookUpLink);
const blocked = vi.mocked(attempts.codeEntryBlocked);
const tried = vi.mocked(attempts.recordCodeTry);

beforeEach(() => {
  vi.clearAllMocks();
  blocked.mockResolvedValue(false);
});

describe("entering an access code (no sign-in: the code is the only permission)", () => {
  it("opens the survey for a code that works, however it was typed", async () => {
    look.mockResolvedValue({ state: "open" } as never);
    await expectRedirect(enterCodeAction({}, form({ code: " k7mq2 xr4tb " })), "/s/K7MQ2-XR4TB");
    expect(look).toHaveBeenCalledWith(DB, "K7MQ2XR4TB");
    // Every look-up counts, right or wrong.
    expect(tried).toHaveBeenCalledWith(DB, "203.0.113.9", false);
    expect(sessionMock.requirePractitioner).not.toHaveBeenCalled();
  });

  it("explains a code that doesn't work and counts it against the address", async () => {
    look.mockResolvedValue({ state: "invalid" });
    const result = await enterCodeAction({}, form({ code: "K7MQ2-XR4TB" }));
    expect(result.error).toMatch(/doesn't work/);
    expect(tried).toHaveBeenCalledWith(DB, "203.0.113.9", true);
  });

  it("refuses without looking up once an address has had too many wrong codes", async () => {
    blocked.mockResolvedValue(true);
    expect(await enterCodeAction({}, form({ code: "K7MQ2-XR4TB" }))).toEqual({ code: "K7MQ2-XR4TB", error: TOO_MANY_TRIES });
    expect(look).not.toHaveBeenCalled();
  });

  it("explains something that isn't a code without looking it up", async () => {
    expect((await enterCodeAction({}, form({ code: "hello" }))).error).toMatch(/10 letters and numbers/);
    expect((await enterCodeAction({}, form({ code: "" }))).error).toBe("Type the code from your card.");
    expect(look).not.toHaveBeenCalled();
  });

  it("says when the survey is closed or the code was used", async () => {
    look.mockResolvedValue({ state: "closed" });
    expect((await enterCodeAction({}, form({ code: "K7MQ2-XR4TB" }))).error).toMatch(/closed/);
    look.mockResolvedValue({ state: "used" });
    expect((await enterCodeAction({}, form({ code: "K7MQ2-XR4TB" }))).error).toMatch(/already been used/);
    expect(tried).toHaveBeenCalledTimes(2);
    expect(tried).not.toHaveBeenCalledWith(DB, "203.0.113.9", true);
  });
});
