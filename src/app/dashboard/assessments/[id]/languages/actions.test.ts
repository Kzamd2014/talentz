import { beforeEach, describe, expect, it, vi } from "vitest";
import * as languages from "@/lib/data/translations";
import { DB, expectRedirect, form, ID, signIn, signOut } from "@/test/actions";
import { addLanguageAction, draftTranslationAction, removeLanguageAction, saveTranslationAction, setLanguageAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/translations", () => ({
  setSurveyLanguage: vi.fn(),
  addTranslation: vi.fn(),
  removeTranslation: vi.fn(),
  saveTranslation: vi.fn(),
  draftTranslation: vi.fn(),
}));

const { setSurveyLanguage, addTranslation, removeTranslation, saveTranslation, draftTranslation } = vi.mocked(languages);
const PAGE = `/dashboard/assessments/${ID}/languages`;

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

describe("addLanguageAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(addLanguageAction(ID, {}, form({ language: "es" })), "/sign-in");
    expect(addTranslation).not.toHaveBeenCalled();
  });

  it("adds it in the practitioner's organization and opens its page", async () => {
    addTranslation.mockResolvedValue("ok");
    await expectRedirect(addLanguageAction(ID, {}, form({ language: "es" })), `${PAGE}/es`);
    expect(addTranslation).toHaveBeenCalledWith(DB, "org-a", ID, "es");
  });

  it("explains every refusal", async () => {
    expect((await addLanguageAction(ID, {}, form({ language: "xx" }))).error).toBeTruthy();
    expect((await addLanguageAction("x", {}, form({ language: "es" }))).error).toBeTruthy();
    expect(addTranslation).not.toHaveBeenCalled();
    for (const [result, message] of [["not-found", /no longer exists/], ["locked", /closed/], ["same-language", /already in Spanish/]] as const) {
      addTranslation.mockResolvedValue(result);
      expect((await addLanguageAction(ID, {}, form({ language: "es" }))).error).toMatch(message);
    }
  });
});

describe("removeLanguageAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(removeLanguageAction(ID, "es"), "/sign-in");
    expect(removeTranslation).not.toHaveBeenCalled();
  });

  it("removes it in the practitioner's organization, or says why not", async () => {
    removeTranslation.mockResolvedValue("ok");
    await expectRedirect(removeLanguageAction(ID, "es"), PAGE);
    expect(removeTranslation).toHaveBeenCalledWith(DB, "org-a", ID, "es");
    removeTranslation.mockResolvedValue("locked");
    expect((await removeLanguageAction(ID, "es")).error).toMatch(/can't change/);
    expect((await removeLanguageAction(ID, "xx")).error).toMatch(/no longer exists/);
  });
});

describe("saveTranslationAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(saveTranslationAction(ID, "es", {}, true), "/sign-in");
    expect(saveTranslation).not.toHaveBeenCalled();
  });

  it("saves a draft or a reviewed translation in the practitioner's organization", async () => {
    saveTranslation.mockResolvedValue({ ok: true });
    expect(await saveTranslationAction(ID, "es", { title: "Pulso" }, false)).toMatchObject({ reviewed: false });
    expect(saveTranslation).toHaveBeenLastCalledWith(DB, "org-a", ID, "es", { title: "Pulso" }, false);
    expect((await saveTranslationAction(ID, "es", { title: "Pulso" }, true)).message).toContain("People can choose Spanish");
    // Only a real `true` puts a language in front of people.
    await saveTranslationAction(ID, "es", null as never, "yes" as never);
    expect(saveTranslation).toHaveBeenLastCalledWith(DB, "org-a", ID, "es", {}, false);
  });

  it("passes on what needs fixing, and refusals", async () => {
    saveTranslation.mockResolvedValue({ ok: false, reason: "errors", errors: { title: "Too long" } });
    expect(await saveTranslationAction(ID, "es", {}, true)).toMatchObject({ errors: { title: "Too long" }, error: expect.stringContaining("1 line needs") });
    saveTranslation.mockResolvedValue({ ok: false, reason: "locked" });
    expect((await saveTranslationAction(ID, "es", {}, true)).error).toMatch(/can't change/);
    expect((await saveTranslationAction("x", "es", {}, true)).error).toMatch(/no longer exists/);
  });
});

describe("draftTranslationAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(draftTranslationAction(ID, "es", {}), "/sign-in");
    expect(draftTranslation).not.toHaveBeenCalled();
  });

  it("saves what is typed as a draft first, then gives back the AI's lines", async () => {
    saveTranslation.mockResolvedValue({ ok: true });
    draftTranslation.mockResolvedValue({ ok: true, drafted: 1, rows: [{ key: "title", kind: "title", text: "Pulse", translation: "Pulso", ai: true, changed: false }] });
    const state = await draftTranslationAction(ID, "es", { title: "" });
    expect(saveTranslation).toHaveBeenCalledWith(DB, "org-a", ID, "es", { title: "" }, false);
    expect(draftTranslation).toHaveBeenCalledWith(DB, "org-a", ID, "es");
    expect(state).toMatchObject({ rows: [{ key: "title", translation: "Pulso" }], message: expect.stringContaining("1 line") });
  });

  it("stops when saving fails, and explains every refusal", async () => {
    saveTranslation.mockResolvedValue({ ok: false, reason: "locked" });
    expect((await draftTranslationAction(ID, "es", {})).error).toMatch(/can't change/);
    expect(draftTranslation).not.toHaveBeenCalled();
    saveTranslation.mockResolvedValue({ ok: true });
    for (const [reason, message] of [["no-ai", /Settings/], ["nothing-to-do", /already/], ["failed", /What you typed is saved/]] as const) {
      draftTranslation.mockResolvedValue({ ok: false, reason });
      expect((await draftTranslationAction(ID, "es", {})).error).toMatch(message);
    }
  });
});
