import { beforeEach, describe, expect, it, vi } from "vitest";
import * as cohorts from "@/lib/data/cohorts";
import { DB, expectRedirect, form, ID, OTHER_ID, signIn, signOut } from "@/test/actions";
import { deleteCohortAction, saveCohortAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/cohorts", () => ({ COHORT_NAME_MAX: 120, createCohort: vi.fn(), updateCohort: vi.fn(), deleteCohort: vi.fn() }));

const m = vi.mocked(cohorts);

function withPeople(fields: Record<string, string>, people: string[]) {
  const f = form(fields);
  for (const p of people) f.append("people", p);
  return f;
}

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("saveCohortAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(saveCohortAction({}, form({ name: "Leaders" })), "/sign-in");
    expect(m.createCohort).not.toHaveBeenCalled();
  });

  it("asks for a name and people from the list", async () => {
    expect(await saveCohortAction({}, form({ name: " " }))).toEqual({ fieldErrors: { name: expect.any(String) } });
    expect(await saveCohortAction({}, withPeople({ name: "Leaders" }, ["x"]))).toEqual({ fieldErrors: { people: expect.any(String) } });
    expect(m.createCohort).not.toHaveBeenCalled();
  });

  it("creates in the practitioner's organization and shows the roll-up", async () => {
    m.createCohort.mockResolvedValue({ ok: true, id: ID });
    await expectRedirect(saveCohortAction({}, withPeople({ name: " Leaders ", orgId: "org-b" }, [OTHER_ID])), `/dashboard/feedback/cohorts/${ID}`);
    expect(m.createCohort).toHaveBeenCalledWith(DB, "org-a", { name: "Leaders", personIds: [OTHER_ID] });
  });

  it("updates an existing cohort and explains refusals", async () => {
    m.updateCohort.mockResolvedValue({ ok: true, id: ID });
    await expectRedirect(saveCohortAction({}, withPeople({ cohortId: ID, name: "Leaders" }, [OTHER_ID])), `/dashboard/feedback/cohorts/${ID}`);
    expect(m.updateCohort).toHaveBeenCalledWith(DB, "org-a", ID, { name: "Leaders", personIds: [OTHER_ID] });
    m.updateCohort.mockResolvedValue({ ok: false, reason: "people" });
    expect(await saveCohortAction({}, withPeople({ cohortId: ID, name: "Leaders" }, [OTHER_ID]))).toEqual({ fieldErrors: { people: expect.stringMatching(/no longer/) } });
    m.updateCohort.mockResolvedValue({ ok: false, reason: "not-found" });
    expect(await saveCohortAction({}, form({ cohortId: ID, name: "Leaders" }))).toEqual({ error: "This cohort wasn't found." });
    expect(await saveCohortAction({}, form({ cohortId: "x", name: "Leaders" }))).toEqual({ error: "This cohort wasn't found." });
  });
});

describe("deleteCohortAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(deleteCohortAction(ID), "/sign-in");
    expect(m.deleteCohort).not.toHaveBeenCalled();
  });

  it("deletes in the practitioner's organization", async () => {
    m.deleteCohort.mockResolvedValue(true);
    await expectRedirect(deleteCohortAction(ID), "/dashboard/feedback/cohorts");
    expect(m.deleteCohort).toHaveBeenCalledWith(DB, "org-a", ID);
    m.deleteCohort.mockResolvedValue(false);
    expect(await deleteCohortAction(ID)).toEqual({ error: "This cohort wasn't found." });
    expect(await deleteCohortAction("x")).toEqual({ error: "This cohort wasn't found." });
  });
});
