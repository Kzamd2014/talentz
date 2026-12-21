import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as fairness from "@/lib/data/fairness-fields";
import * as people from "@/lib/data/people";
import * as pseudonyms from "@/lib/data/pseudonyms";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import {
  addPersonAction,
  createTeamAction,
  deleteTeamAction,
  pastePeopleAction,
  removePersonAction,
  setTeamManagersAction,
  updatePersonAction,
  updateTeamAction,
} from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/pseudonyms", () => ({ isPseudonymous: vi.fn(async () => false) }));
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/fairness-fields", () => ({
  setPersonFairness: vi.fn(async () => "ok"),
  listFairnessFields: vi.fn(async () => [{ id: "22222222-2222-4222-8222-222222222222", name: "Gender", choices: ["Woman", "Man"] }]),
}));
vi.mock("@/lib/data/people", () => ({
  addPerson: vi.fn(),
  createTeam: vi.fn(),
  deleteTeam: vi.fn(),
  pastePeople: vi.fn(),
  removePerson: vi.fn(),
  setTeamManagers: vi.fn(),
  updatePerson: vi.fn(),
  updateTeam: vi.fn(),
}));

const m = vi.mocked(people);
const personForm = (extra: Record<string, string> = {}) => form({ name: "Kim Lee", email: "Kim@Org-A.test", team: "", jobTitle: "", ...extra });
const teamForm = (extra: Record<string, string> = {}) => form({ name: "Sales", groupTags: "Sales East, Sales West", ...extra });

const calls = () => [
  createTeamAction({}, teamForm()),
  updateTeamAction(ID, {}, teamForm()),
  deleteTeamAction(ID),
  setTeamManagersAction(ID, {}, form({ managerId: "user-m" })),
  addPersonAction({}, personForm()),
  updatePersonAction(ID, {}, personForm()),
  removePersonAction(ID),
  pastePeopleAction({}, form({ people: "Kim, kim@org-a.test" })),
];

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("people and team actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of calls()) await expectRedirect(call, "/sign-in");
    for (const fn of mockedFns(m)) expect(fn).not.toHaveBeenCalled();
  });

  it("don't run for managers: requirePractitioner sends them to their own view", async () => {
    sessionMock.requirePractitioner.mockReset();
    sessionMock.requirePractitioner.mockImplementation(async () => {
      const { navigationMock } = await import("@/test/actions");
      return navigationMock.redirect("/manager");
    });
    for (const call of calls()) await expectRedirect(call, "/manager");
    for (const fn of mockedFns(m)) expect(fn).not.toHaveBeenCalled();
  });

  it("add a team to the practitioner's organization, ignoring any organization sent from the browser", async () => {
    m.createTeam.mockResolvedValue({ ok: true, id: ID });
    const result = await createTeamAction({}, teamForm({ orgId: "org-b" }));
    expect(m.createTeam).toHaveBeenCalledWith(DB, "org-a", { name: "Sales", groupTags: ["Sales East", "Sales West"] });
    expect(result).toEqual({ saved: 1, message: "Sales was added." });
  });

  it("explain a team name or survey group that's already used, and keep what was typed", async () => {
    m.createTeam.mockResolvedValue({ ok: false, reason: "tag-taken", tag: "Sales East", team: "East" });
    const result = await createTeamAction({}, teamForm());
    expect(result.fieldErrors?.groupTags).toMatch(/"Sales East" already belongs to East/);
    expect(result.values).toEqual({ name: "Sales", groupTags: "Sales East, Sales West" });
    m.updateTeam.mockResolvedValue({ ok: false, reason: "name-taken" });
    expect((await updateTeamAction(ID, {}, teamForm())).fieldErrors?.name).toMatch(/already has this name/);
    expect((await createTeamAction({}, teamForm({ name: "" }))).fieldErrors?.name).toBe("Enter a team name.");
  });

  it("save and delete a team, then go back to the list", async () => {
    m.updateTeam.mockResolvedValue({ ok: true, id: ID });
    await expectRedirect(updateTeamAction(ID, {}, teamForm()), "/dashboard/people?done=team-saved");
    expect(m.updateTeam).toHaveBeenCalledWith(DB, "org-a", ID, expect.objectContaining({ name: "Sales" }));
    m.deleteTeam.mockResolvedValue("Sales");
    await expectRedirect(deleteTeamAction(ID), "/dashboard/people?done=team-removed");
    expect(m.deleteTeam).toHaveBeenCalledWith(DB, "org-a", ID);
    m.deleteTeam.mockResolvedValue(null);
    expect((await deleteTeamAction(ID)).error).toMatch(/no longer exists/);
    expect((await deleteTeamAction("not-a-uuid")).error).toMatch(/no longer exists/);
  });

  it("let only owners choose a team's managers", async () => {
    m.setTeamManagers.mockResolvedValue("ok");
    const chosen = new FormData();
    chosen.append("managerId", "user-m");
    chosen.append("managerId", "user-n");
    expect(await setTeamManagersAction(ID, {}, chosen)).toEqual({ message: "Managers saved." });
    expect(m.setTeamManagers).toHaveBeenCalledWith(DB, "org-a", "user-a", ID, ["user-m", "user-n"]);
    m.setTeamManagers.mockResolvedValue("not-manager");
    expect((await setTeamManagersAction(ID, {}, chosen)).error).toMatch(/no longer a manager/);

    m.setTeamManagers.mockClear();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await setTeamManagersAction(ID, {}, chosen)).toEqual({ error: "Only an owner of your organization can do this." });
    expect(m.setTeamManagers).not.toHaveBeenCalled();
  });

  it("add a person with a team, and refuse a team id that isn't one", async () => {
    m.addPerson.mockResolvedValue({ ok: true, id: OTHER_ID, code: "P-1234" });
    const result = await addPersonAction({}, personForm({ team: ID, jobTitle: "Lead" }));
    expect(m.addPerson).toHaveBeenCalledWith(DB, "org-a", { name: "Kim Lee", email: "kim@org-a.test", jobTitle: "Lead", level: null, location: null, teamId: ID });
    expect(result).toEqual({ saved: 1, message: "Kim Lee was added." });

    m.addPerson.mockClear();
    expect((await addPersonAction({}, personForm({ team: "drop table" }))).fieldErrors?.team).toMatch(/Choose a team/);
    expect((await addPersonAction({}, personForm({ email: "nope" }))).fieldErrors?.email).toMatch(/valid work email/);
    expect(m.addPerson).not.toHaveBeenCalled();
    m.addPerson.mockResolvedValue({ ok: false, reason: "email-taken" });
    expect((await addPersonAction({}, personForm())).fieldErrors?.email).toMatch(/already has this email/);
  });

  it("save and remove a person, then go back to the list", async () => {
    m.updatePerson.mockResolvedValue({ ok: true, id: ID, code: "P-1234" });
    await expectRedirect(updatePersonAction(ID, {}, personForm()), "/dashboard/people?done=person-saved");
    expect(m.updatePerson).toHaveBeenCalledWith(DB, "org-a", ID, expect.objectContaining({ email: "kim@org-a.test", teamId: null }));
    m.updatePerson.mockResolvedValue({ ok: false, reason: "not-found" });
    expect((await updatePersonAction(ID, {}, personForm())).error).toMatch(/no longer on the list/);
    m.removePerson.mockResolvedValue("Kim Lee");
    await expectRedirect(removePersonAction(ID), "/dashboard/people?done=person-removed");
    expect(m.removePerson).toHaveBeenCalledWith(DB, "org-a", ID);
    // The activity record says a removal happened without naming anyone.
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "person_removed");
  });

  it("save a pasted list and report skipped lines by number", async () => {
    m.pastePeople.mockResolvedValue({ added: 1, updated: 0, teamsCreated: ["Sales"], leftAlone: 0 });
    const result = await pastePeopleAction({}, form({ people: "Kim, kim@org-a.test, Sales\nno email" }));
    expect(m.pastePeople).toHaveBeenCalledWith(DB, "org-a", [expect.objectContaining({ email: "kim@org-a.test", teamName: "Sales" })], { updateKnown: true });
    expect(result.message).toBe("1 person added, 0 updated, new team: Sales. 1 line was skipped; see below.");
    expect(result.problems).toEqual([{ line: 2, text: "no email", reason: "needs a valid work email address" }]);

    m.pastePeople.mockClear();
    expect((await pastePeopleAction({}, form({ people: "" }))).error).toMatch(/No one to add/);
    expect(m.pastePeople).not.toHaveBeenCalled();
  });
});

describe("people actions in pseudonymous mode", () => {
  beforeEach(() => vi.mocked(pseudonyms.isPseudonymous).mockResolvedValue(true));
  afterEach(() => vi.mocked(pseudonyms.isPseudonymous).mockResolvedValue(false));

  it("save level, location and fairness fields with a person, only for the practitioner's organization", async () => {
    m.addPerson.mockResolvedValue({ ok: true, id: OTHER_ID, code: "P-1234" });
    const field = "22222222-2222-4222-8222-222222222222";
    const f = personForm({ level: " Manager ", location: "Leeds", [`fairness:${field}`]: "Woman", "fairness:not-a-uuid": "x" });
    expect(await addPersonAction({}, f)).toMatchObject({ saved: 1 });
    expect(m.addPerson).toHaveBeenCalledWith(DB, "org-a", expect.objectContaining({ level: "Manager", location: "Leeds" }));
    expect(fairness.setPersonFairness).toHaveBeenCalledWith(DB, "org-a", OTHER_ID, { [field]: "Woman" });
    // A value that isn't a choice is refused before the person is added.
    m.addPerson.mockClear();
    const bad = personForm({ [`fairness:${field}`]: "Robot" });
    expect((await addPersonAction({}, bad)).error).toMatch(/fairness fields have changed/);
    expect(m.addPerson).not.toHaveBeenCalled();
  });

  it("names the code, not the person, after an add", async () => {
    m.addPerson.mockResolvedValue({ ok: true, id: OTHER_ID, code: "P-4821" });
    expect((await addPersonAction({}, personForm())).message).toBe("P-4821 was added.");
  });

  it("an edit with a blank name and email keeps them", async () => {
    m.updatePerson.mockResolvedValue({ ok: true, id: ID, code: "P-4821" });
    await expectRedirect(updatePersonAction(ID, {}, personForm({ name: "", email: "", jobTitle: "Lead" })), "/dashboard/people?done=person-saved");
    expect(m.updatePerson).toHaveBeenLastCalledWith(DB, "org-a", ID, { name: null, email: null, jobTitle: "Lead", level: null, location: null, teamId: null });
    expect((await updatePersonAction(ID, {}, personForm({ name: "", email: "nope" }))).fieldErrors?.email).toMatch(/valid work email/);
  });

  it("only an owner changes a name or email, or updates people by paste", async () => {
    m.updatePerson.mockClear();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect((await updatePersonAction(ID, {}, personForm({ name: "", email: "me@org-a.test" }))).error).toMatch(/only an owner/);
    expect((await updatePersonAction(ID, {}, personForm({ name: "New Name", email: "" }))).error).toMatch(/only an owner/);
    expect(m.updatePerson).not.toHaveBeenCalled();
    m.pastePeople.mockResolvedValue({ added: 0, updated: 0, teamsCreated: [], leftAlone: 1 });
    const pasted = await pastePeopleAction({}, form({ people: "Kim, kim@org-a.test" }));
    expect(m.pastePeople).toHaveBeenLastCalledWith(DB, "org-a", expect.any(Array), { updateKnown: false });
    expect(pasted.message).toMatch(/1 person was already on the list and left as they were/);
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "owner" });
    await pastePeopleAction({}, form({ people: "Kim, kim@org-a.test" }));
    expect(m.pastePeople).toHaveBeenLastCalledWith(DB, "org-a", expect.any(Array), { updateKnown: true });
  });
});
