import { beforeEach, describe, expect, it, vi } from "vitest";
import * as languages from "@/lib/data/survey-languages";
import { DB, expectRedirect, form, ID, signIn, signOut } from "@/test/actions";
import { setLanguageAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/survey-languages", () => ({ setSurveyLanguage: vi.fn() }));

const setSurveyLanguage = vi.mocked(languages.setSurveyLanguage);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("setLanguageAction", () => {
  it("needs a signed-in practitioner and touches nothing otherwise", async () => {
    signOut();
    await expectRedirect(setLanguageAction(ID, {}, form({ language: "es" })), "/sign-in");
    expect(setSurveyLanguage).not.toHaveBeenCalled();
  });

  it("saves the language in the practitioner's organization", async () => {
    setSurveyLanguage.mockResolvedValue("saved");
    expect(await setLanguageAction(ID, {}, form({ language: "es" }))).toEqual({ message: expect.stringContaining("Spanish") });
    expect(setSurveyLanguage).toHaveBeenCalledWith(DB, "org-a", ID, "es");
  });

  it("refuses unknown languages, bad ids and surveys that have opened", async () => {
    expect((await setLanguageAction(ID, {}, form({ language: "xx" }))).error).toBeTruthy();
    expect((await setLanguageAction("x", {}, form({ language: "es" }))).error).toBeTruthy();
    expect(setSurveyLanguage).not.toHaveBeenCalled();
    setSurveyLanguage.mockResolvedValue("not-draft");
    expect((await setLanguageAction(ID, {}, form({ language: "es" }))).error).toMatch(/has opened/);
    setSurveyLanguage.mockResolvedValue("not-found");
    expect((await setLanguageAction(ID, {}, form({ language: "es" }))).error).toMatch(/no longer exists/);
  });
});
