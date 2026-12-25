import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as library from "@/lib/data/template-library";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import { deleteTemplateAction, importPackAction, previewPackAction, saveTemplateAction } from "./actions";
import { GET } from "./download/route";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/template-library", () => ({
  MAX_OWN_TEMPLATES: 200,
  addTemplates: vi.fn(),
  alreadyHere: vi.fn(() => null),
  assessmentAsTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  getShareable: vi.fn(),
  listLibrary: vi.fn(async () => []),
}));

const m = vi.mocked(library);
const FILE = readFileSync("public/samples/template-pack-sample.json", "utf8");
const TEMPLATE = {
  name: "Équipe: check",
  description: "",
  kind: "pulse" as const,
  license: null,
  content: { audience: "team" as const, competencies: [{ name: "A", items: [{ text: "B" }] }], commentQuestions: [] },
};
const download = (query: string) => GET(new Request(`http://localhost/dashboard/templates/download${query}`));

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("template actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(saveTemplateAction(ID, {}, form({ name: "X" })), "/sign-in");
    await expectRedirect(deleteTemplateAction(ID), "/sign-in");
    await expectRedirect(previewPackAction(FILE), "/sign-in");
    await expectRedirect(importPackAction(FILE, [0]), "/sign-in");
    await expectRedirect(download(`?id=${ID}`), "/sign-in");
    for (const fn of mockedFns(m)) expect(fn).not.toHaveBeenCalled();
  });

  it("save an assessment in the practitioner's organization", async () => {
    m.assessmentAsTemplate.mockResolvedValue({ template: TEMPLATE, replaced: 0, check: [] });
    m.addTemplates.mockResolvedValue({ ok: true, ids: [OTHER_ID] });
    await expectRedirect(saveTemplateAction(ID, {}, form({ name: " My  set ", description: "" })), `/dashboard/templates/${OTHER_ID}?done=saved`);
    expect(m.assessmentAsTemplate).toHaveBeenCalledWith(DB, "org-a", ID, { name: "My set", description: "" });
    expect(m.addTemplates).toHaveBeenCalledWith(DB, "org-a", [TEMPLATE]);
  });

  it("explain what stops a save", async () => {
    expect(await saveTemplateAction(ID, {}, form({ name: " " }))).toMatchObject({ fieldErrors: { name: expect.any(String) } });
    expect(await saveTemplateAction("nope", {}, form({ name: "X" }))).toMatchObject({ error: expect.stringMatching(/no longer/) });
    m.assessmentAsTemplate.mockResolvedValue({ template: { ...TEMPLATE, content: { ...TEMPLATE.content, competencies: [] } }, replaced: 0, check: [] });
    expect(await saveTemplateAction(ID, {}, form({ name: "X" }))).toMatchObject({ error: expect.stringMatching(/Add questions/) });
    m.assessmentAsTemplate.mockResolvedValue({ template: TEMPLATE, replaced: 0, check: [] });
    m.addTemplates.mockResolvedValue({ ok: false, reason: "full" });
    expect(await saveTemplateAction(ID, {}, form({ name: "X" }))).toMatchObject({ error: expect.stringMatching(/up to 200/) });
  });

  it("preview a file without saving, and check it again on import", async () => {
    expect(await previewPackAction(FILE)).toMatchObject({ ok: true, templates: [{ here: null, notes: [], template: { name: "Meetings check" } }] });
    expect(m.addTemplates).not.toHaveBeenCalled();
    expect(await previewPackAction("nope")).toMatchObject({ ok: false });
    expect(await importPackAction("{}", [0])).toMatchObject({ ok: false });
    expect(await importPackAction(FILE, [])).toMatchObject({ ok: false, errors: [expect.stringMatching(/Tick/)] });
    expect(await importPackAction(FILE, [7])).toMatchObject({ ok: false });
    expect(await importPackAction(FILE, "0" as unknown as number[])).toMatchObject({ ok: false });
    expect(m.addTemplates).not.toHaveBeenCalled();
    m.addTemplates.mockResolvedValue({ ok: true, ids: [ID] });
    expect(await importPackAction(FILE, [0])).toEqual({ ok: true, added: [{ id: ID, name: "Meetings check" }] });
    expect(m.addTemplates).toHaveBeenCalledWith(DB, "org-a", [expect.objectContaining({ name: "Meetings check" })]);
  });

  it("delete only in the practitioner's organization", async () => {
    m.deleteTemplate.mockResolvedValue(false);
    expect(await deleteTemplateAction(ID)).toMatchObject({ error: expect.any(String) });
    m.deleteTemplate.mockResolvedValue(true);
    await expectRedirect(deleteTemplateAction(ID), "/dashboard/templates?done=deleted");
    expect(m.deleteTemplate).toHaveBeenCalledWith(DB, "org-a", ID);
  });

  it("download the chosen templates as a file that isn't cached", async () => {
    m.getShareable.mockResolvedValue([{ ...TEMPLATE, id: ID, own: true, replaced: 2, check: ["Kim"] }]);
    const response = await download(`?id=${ID}&id=${ID}&id=nope`);
    expect(m.getShareable).toHaveBeenCalledWith(DB, "org-a", [ID]);
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="talentz-template-equipe-check.json"');
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = await response.text();
    expect(text).not.toMatch(new RegExp(`${ID}|Kim|replaced|own`));
    m.getShareable.mockResolvedValue([]);
    expect((await download(`?id=${ID}`)).status).toBe(404);
    expect((await download("")).headers.get("location")).toBe("/dashboard/templates?done=choose");
  });
});
