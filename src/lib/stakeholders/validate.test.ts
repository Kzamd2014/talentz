import { describe, expect, it } from "vitest";
import { cleanLevel, influenceWord, supportWord, validateStakeholder } from "./validate";

describe("validateStakeholder", () => {
  it("tidies text and keeps the grid position", () => {
    const result = validateStakeholder({
      name: "  Head of   Sales ",
      group: " Sales ",
      notes: " Worried about targets.\nAsk again in March. ",
      influence: "5",
      support: "2",
      action: "",
      actionOwner: "  ",
    });
    expect(result).toEqual({
      ok: true,
      stakeholder: {
        name: "Head of Sales",
        group: "Sales",
        notes: "Worried about targets.\nAsk again in March.",
        influence: 5,
        support: 2,
        action: null,
        actionOwner: null,
      },
    });
  });

  it("reports each problem against its field", () => {
    const result = validateStakeholder({ name: " ", influence: "6", support: "x", action: "a".repeat(301) });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.fieldErrors).sort()).toEqual(["action", "influence", "name", "support"]);
    expect(result.errors).toHaveLength(4);
  });

  it("accepts only whole levels from 1 to 5", () => {
    expect(["1", "5", 3].map(cleanLevel)).toEqual([1, 5, 3]);
    expect(["0", "2.5", "", undefined, "10", {}].map(cleanLevel)).toEqual([null, null, null, null, null, null]);
    expect([influenceWord(1), supportWord(5)]).toEqual(["Very low", "Championing"]);
  });
});
