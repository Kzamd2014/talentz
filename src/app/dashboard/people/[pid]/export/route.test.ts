import { beforeEach, describe, expect, it, vi } from "vitest";
import * as people from "@/lib/data/people";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/people", () => ({ exportPerson: vi.fn(), recordPersonExport: vi.fn() }));

const exportPerson = vi.mocked(people.exportPerson);
const get = (pid: string) => GET(new Request("https://talentz.test/x"), { params: Promise.resolve({ pid }) });

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("downloading what Talentz holds about a person", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(get(ID), "/sign-in");
    expect(exportPerson).not.toHaveBeenCalled();
  });

  it("returns a JSON file for a person in the practitioner's organization", async () => {
    exportPerson.mockResolvedValue({
      about: "x",
      exportedAt: "2026-12-13T00:00:00.000Z",
      organization: "Org A",
      person: { name: "Kim Lee", email: "kim@org-a.test", team: null, jobTitle: null, level: null, location: null, matchedToStaffDirectory: false, addedOn: "2026-12-01" },
      fairnessFields: [],
      developmentPlans: [],
      cohorts: [],
      talentReviews: [],
      calibrationMoves: [],
      succession: { rolesHeld: [], successorFor: [] },
      talentPools: [],
    });
    const response = await get(ID);
    expect(exportPerson).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="talentz-kim-lee.json"');
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).person.email).toBe("kim@org-a.test");
    expect(people.recordPersonExport).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), ID);
  });

  it("is not found for anyone else, or a bad id", async () => {
    exportPerson.mockResolvedValue(null);
    expect((await get(ID)).status).toBe(404);
    expect((await get("nope")).status).toBe(404);
    expect(exportPerson).toHaveBeenCalledTimes(1);
  });
});
