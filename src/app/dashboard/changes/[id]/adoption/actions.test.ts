import { beforeEach, describe, expect, it, vi } from "vitest";
import * as adoption from "@/lib/data/adoption";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import { addValueAction, createMeasureAction, deleteMeasureAction, deleteValueAction, pasteValuesAction, updateMeasureAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/adoption", () => ({
  createMeasure: vi.fn(),
  updateMeasure: vi.fn(),
  deleteMeasure: vi.fn(),
  recordValues: vi.fn(),
  deleteValue: vi.fn(),
}));

const m = vi.mocked(adoption);
const VALUE_ID = "5d6e7f80-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const measure = () => form({ name: " Teams on the rota ", unit: "%", target: "80", orgId: "org-b" });
const parsed = { name: "Teams on the rota", unit: "%", target: 80 };
const page = `/dashboard/changes/${ID}/adoption`;

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("adoption actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of [
      createMeasureAction(ID, {}, measure()),
      updateMeasureAction(ID, OTHER_ID, {}, measure()),
      deleteMeasureAction(ID, OTHER_ID),
      addValueAction(ID, OTHER_ID, {}, form({ recordedOn: "2027-01-01", value: "5" })),
      pasteValuesAction(ID, OTHER_ID, {}, form({ csv: "2027-01-01,5" })),
      deleteValueAction(ID, OTHER_ID, VALUE_ID),
    ]) {
      await expectRedirect(call, "/sign-in");
    }
    for (const fn of mockedFns(adoption)) expect(fn).not.toHaveBeenCalled();
  });

  it("add, edit and delete measures in the practitioner's organization", async () => {
    m.createMeasure.mockResolvedValue(OTHER_ID);
    expect(await createMeasureAction(ID, {}, measure())).toEqual({ saved: 1, message: "Teams on the rota was added." });
    expect(m.createMeasure).toHaveBeenCalledWith(DB, "org-a", ID, parsed);
    expect(await createMeasureAction(ID, {}, form({ name: "Use by ana@example.com", target: "x" }))).toMatchObject({
      fieldErrors: { name: expect.stringMatching(/email/), target: expect.any(String) },
      values: { name: "Use by ana@example.com" },
    });
    expect(m.createMeasure).toHaveBeenCalledTimes(1);

    m.updateMeasure.mockResolvedValue(true);
    await expectRedirect(updateMeasureAction(ID, OTHER_ID, {}, measure()), `${page}?done=saved`);
    expect(m.updateMeasure).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, parsed);
    m.updateMeasure.mockResolvedValue(false);
    expect((await updateMeasureAction(ID, OTHER_ID, {}, measure())).errors).toEqual(["This measure no longer exists."]);

    m.deleteMeasure.mockResolvedValue(true);
    await expectRedirect(deleteMeasureAction(ID, OTHER_ID), `${page}?done=removed`);
    expect(m.deleteMeasure).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID);
  });

  it("record typed and pasted values, saving nothing when a pasted line is wrong", async () => {
    m.recordValues.mockResolvedValue(1);
    expect(await addValueAction(ID, OTHER_ID, {}, form({ recordedOn: "2027-01-01", value: "45%" }))).toEqual({
      saved: 1,
      message: "Saved 45 for Jan 1, 2027.",
    });
    expect(m.recordValues).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, [{ recordedOn: "2027-01-01", value: 45 }]);
    expect(await addValueAction(ID, OTHER_ID, {}, form({ recordedOn: "", value: "lots" }))).toMatchObject({
      fieldErrors: { recordedOn: expect.any(String), value: expect.any(String) },
      typed: { value: "lots" },
    });

    const refused = await pasteValuesAction(ID, OTHER_ID, {}, form({ csv: "2027-01-01,5\nyesterday,6" }));
    expect(refused).toMatchObject({ problems: [{ line: 2 }], typed: { csv: "2027-01-01,5\nyesterday,6" } });
    expect(m.recordValues).toHaveBeenCalledTimes(1);

    m.recordValues.mockResolvedValue(2);
    expect(await pasteValuesAction(ID, OTHER_ID, { saved: 1 }, form({ csv: "Date,Value\n2027-01-01,5\n2027-02-01,6" }))).toEqual({
      saved: 2,
      message: "Saved 2 values.",
    });
    m.recordValues.mockResolvedValue(null);
    expect((await pasteValuesAction(ID, OTHER_ID, {}, form({ csv: "2027-01-01,5" }))).error).toBe("This measure no longer exists.");

    m.deleteValue.mockResolvedValue(true);
    expect(await deleteValueAction(ID, OTHER_ID, VALUE_ID)).toEqual({ ok: true });
    expect(m.deleteValue).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, VALUE_ID);
  });

  it("refuse bad ids without touching anything", async () => {
    expect((await createMeasureAction("x", {}, measure())).errors).toBeTruthy();
    expect((await updateMeasureAction(ID, "x", {}, measure())).errors).toBeTruthy();
    expect((await deleteMeasureAction(ID, "x")).error).toBeTruthy();
    expect((await addValueAction(ID, "x", {}, form({ recordedOn: "2027-01-01", value: "5" }))).error).toBeTruthy();
    expect((await pasteValuesAction("x", OTHER_ID, {}, form({ csv: "2027-01-01,5" }))).error).toBeTruthy();
    expect((await deleteValueAction(ID, OTHER_ID, "x")).error).toBeTruthy();
    for (const fn of mockedFns(adoption)) expect(fn).not.toHaveBeenCalled();
  });
});
