import { beforeEach, describe, expect, it, vi } from "vitest";
import * as data from "@/lib/data/ask";
import { DB, expectRedirect, signIn, signOut } from "@/test/actions";
import { askAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/ask", () => ({ ask: vi.fn() }));

const ask = vi.mocked(data.ask);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("askAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(askAction("How are we doing?"), "/sign-in");
    expect(ask).not.toHaveBeenCalled();
  });

  it("answers from the practitioner's own organization", async () => {
    const asked = { ok: false, error: "Type a question first." } as const;
    ask.mockResolvedValue(asked);
    expect(await askAction("")).toEqual(asked);
    expect(ask).toHaveBeenCalledWith(DB, "org-a", "", { about: undefined });
    await askAction("How is it going?", "some-id");
    expect(ask).toHaveBeenLastCalledWith(DB, "org-a", "How is it going?", { about: "some-id" });
  });
});
