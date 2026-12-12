import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ai from "@/lib/data/ai";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { clearAiThemesAction, writeAiThemesAction } from "./ai-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/ai", () => ({ generateAiThemes: vi.fn(), clearAiThemes: vi.fn() }));

const generate = vi.mocked(ai.generateAiThemes);
const clear = vi.mocked(ai.clearAiThemes);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("AI theme actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(writeAiThemesAction(ID), "/sign-in");
    await expectRedirect(clearAiThemesAction(ID), "/sign-in");
    expect(generate).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it("write and clear themes in the practitioner's organization", async () => {
    generate.mockResolvedValue({ ok: true });
    clear.mockResolvedValue(true);
    expect(await writeAiThemesAction(ID)).toEqual({ ok: true });
    expect(generate).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(await clearAiThemesAction(ID)).toEqual({ ok: true });
    expect(clear).toHaveBeenCalledWith(DB, "org-a", ID);
  });

  it("pass on refusals, such as under the floor, and refuse bad ids", async () => {
    generate.mockResolvedValue({ ok: false, error: "Themes can be written once 5 people have answered." });
    expect(await writeAiThemesAction(ID)).toEqual({ error: "Themes can be written once 5 people have answered." });
    clear.mockResolvedValue(false);
    expect(await clearAiThemesAction(ID)).toEqual({ error: "This assessment wasn't found." });
    vi.clearAllMocks();
    expect(await writeAiThemesAction("x")).toEqual({ error: "This assessment wasn't found." });
    expect(await clearAiThemesAction("x")).toEqual({ error: "This assessment wasn't found." });
    expect(generate).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });
});
