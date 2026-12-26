import { beforeEach, describe, expect, it, vi } from "vitest";
import * as fairness from "@/lib/data/fairness-fields";
import * as imports from "@/lib/data/people-import";
import { DB, expectRedirect, mockedFns, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { applyImportAction, previewImportAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/people-import", () => ({ planImport: vi.fn(), applyImport: vi.fn() }));
vi.mock("@/lib/data/fairness-fields", () => ({ listFairnessFields: vi.fn(async () => []) }));

const m = vi.mocked(imports);
const CSV = "Name,Work email,Department\nKim Lee,kim@org-a.test,Sales\nBad,nope,\n";
const MAP = { name: "0", email: "1", team: "2", jobTitle: "", level: "", location: "", managerEmail: "" };
const EMPTY_PLAN = { adds: [], changes: [], unchanged: 0, leftAlone: 0, leavers: [], canRemoveLeavers: true, newTeams: [], managerLinks: [], managerNotes: [] };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("people import actions", () => {
  it("need a signed-in practitioner and read nothing otherwise", async () => {
    signOut();
    await expectRedirect(previewImportAction({ csv: CSV }, null), "/sign-in");
    await expectRedirect(applyImportAction({ csv: CSV }, MAP, false), "/sign-in");
    for (const fn of mockedFns(m)) expect(fn).not.toHaveBeenCalled();
  });

  it("preview with guessed columns, in the practitioner's organization, reporting bad lines", async () => {
    m.planImport.mockResolvedValue(EMPTY_PLAN);
    const result = await previewImportAction({ csv: CSV }, null);
    expect(m.planImport).toHaveBeenCalledWith(DB, "org-a", [
      { line: 2, name: "Kim Lee", email: "kim@org-a.test", teamName: "Sales", jobTitle: null, managerEmail: null, fairness: {} },
    ], { owner: true });
    expect(result).toMatchObject({ ok: true, header: ["Name", "Work email", "Department"], map: { name: 0, email: 1, team: 2 }, rows: 2 });
    expect(result.ok && result.problems).toEqual([{ line: 3, reason: "Enter a valid work email address." }]);
  });

  it("ask for the name and email columns before previewing", async () => {
    const result = await previewImportAction({ csv: CSV }, { ...MAP, email: "" });
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/name and work email/) });
    expect(m.planImport).not.toHaveBeenCalled();
    expect(await previewImportAction({ csv: "" }, null)).toMatchObject({ ok: false });
    expect(await previewImportAction({ csv: CSV }, { ...MAP, name: "9" })).toMatchObject({ ok: false });
  });

  it("apply only removes people not in the file when asked, and tells non-owners' imports apart", async () => {
    m.applyImport.mockResolvedValue({ added: 1, updated: 0, removed: 0, teamsCreated: 1, managersLinked: 0, leftAlone: 0 });
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    const result = await applyImportAction({ csv: CSV }, MAP, "yes" as unknown as boolean);
    expect(m.applyImport).toHaveBeenCalledWith(DB, "org-a", expect.any(Array), { owner: false, removeLeavers: false });
    expect(result).toEqual({ ok: true, summary: expect.objectContaining({ added: 1 }) });
    await applyImportAction({ csv: CSV }, MAP, true);
    expect(m.applyImport).toHaveBeenLastCalledWith(DB, "org-a", expect.any(Array), { owner: false, removeLeavers: true });
  });

  it("matches fairness fields by their name, and reads only their own choices", async () => {
    vi.mocked(fairness.listFairnessFields).mockResolvedValueOnce([{ id: "f1", name: "Age band", choices: ["Under 30", "30 and over"] }]);
    m.planImport.mockResolvedValue(EMPTY_PLAN);
    const result = await previewImportAction({ csv: "Name,Work email,Age band\nKim Lee,kim@org-a.test,under 30\nJo,jo@org-a.test,Teen\n" }, null);
    expect(result).toMatchObject({ ok: true, fairness: [{ id: "f1", name: "Age band", column: 2 }], problems: [{ line: 3 }] });
    expect(fairness.listFairnessFields).toHaveBeenCalledWith(DB, "org-a");
    expect(m.planImport.mock.calls[0][2]).toEqual([expect.objectContaining({ email: "kim@org-a.test", fairness: { f1: "Under 30" } })]);
  });
});
