import { beforeEach, describe, expect, it, vi } from "vitest";
import { questionsIn } from "@/lib/checks/questions";
import * as checks from "@/lib/data/change-checks";
import * as plans from "@/lib/data/change-plan";
import { cacheMock, DB, expectRedirect, form, ID, mockedFns, signIn, signOut } from "@/test/actions";
import { addGapsAction, saveCheckAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/change-checks", () => ({ saveCheck: vi.fn() }));
vi.mock("@/lib/data/change-plan", () => ({ addGapsToPlan: vi.fn() }));

const save = vi.mocked(checks.saveCheck);
const add = vi.mocked(plans.addGapsToPlan);
const filled = () => form({ ...Object.fromEntries(questionsIn("risk").map((q) => [q.key, "2"])), orgId: "org-b" });
const answers = Object.fromEntries(questionsIn("risk").map((q) => [q.key, 2]));

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("check actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(saveCheckAction(ID, "risk", {}, filled()), "/sign-in");
    await expectRedirect(addGapsAction(ID, {}, form({ gap: "check-risk-pace" })), "/sign-in");
    for (const fn of [...mockedFns(checks), ...mockedFns(plans)]) expect(fn).not.toHaveBeenCalled();
  });

  it("save to the practitioner's own organization and go back to the result", async () => {
    save.mockResolvedValue(true);
    await expectRedirect(saveCheckAction(ID, "risk", {}, filled()), `/dashboard/changes/${ID}/checks?done=risk`);
    expect(save).toHaveBeenCalledWith(DB, "org-a", ID, "risk", answers);
  });

  it("name the questions with no answer and keep the rest", async () => {
    const part = filled();
    part.delete("pace");
    expect(await saveCheckAction(ID, "risk", { tries: 1 }, part)).toMatchObject({ missing: ["pace"], values: { reach: "2", pace: "" }, tries: 2 });
    expect(await saveCheckAction(ID, "everything", {}, filled())).toMatchObject({ error: "This change no longer exists." });
    expect(save).not.toHaveBeenCalled();
    save.mockResolvedValue(false);
    expect(await saveCheckAction(ID, "risk", {}, filled())).toMatchObject({ error: "This change no longer exists." });
  });

  it("add the chosen gaps and say what happened", async () => {
    const two = new FormData();
    two.append("gap", "check-risk-pace");
    two.append("gap", "check-risk-busy");
    add.mockResolvedValue({ result: "saved", added: 2, drafted: false });
    expect(await addGapsAction(ID, {}, two)).toEqual({ message: "2 actions were added to the change plan." });
    expect(add).toHaveBeenCalledWith(DB, "org-a", ID, ["check-risk-pace", "check-risk-busy"]);
    expect(cacheMock.revalidatePath).toHaveBeenCalledWith("/dashboard/actions");
    add.mockResolvedValue({ result: "saved", added: 1, drafted: true });
    expect((await addGapsAction(ID, {}, two)).message).toContain("saved its draft with this in it");
    add.mockResolvedValue({ result: "full", added: 0, drafted: false });
    expect((await addGapsAction(ID, {}, two)).error).toContain("up to 30 actions");
    expect(await addGapsAction(ID, {}, form({}))).toEqual({ error: "Choose at least one action to add." });
  });
});
