import { describe, expect, it } from "vitest";
import { bundledTemplates } from "@/templates";
import { orderTemplates } from "./template-order";

const t = (key: string | null, own = false) => ({ key, own });
const keys = (list: { key: string | null }[]) => list.map((x) => x.key);

describe("orderTemplates", () => {
  const list = [t("change-readiness"), t("training-program"), t("engagement-pulse"), t("something-new"), t(null, true)];

  it("offers your own first, then the short pulse, with unknown ones last", () => {
    expect(keys(orderTemplates(list))).toEqual([null, "engagement-pulse", "change-readiness", "training-program", "something-new"]);
  });

  it("puts readiness first for a change", () => {
    expect(keys(orderTemplates(list, true)).slice(0, 2)).toEqual(["change-readiness", null]);
  });

  it("has a place for every bundled survey template", () => {
    const surveys = bundledTemplates.filter((b) => b.content.audience !== "360").map((b) => t(b.key));
    expect(keys(orderTemplates([...surveys, t("zz-unknown")])).at(-1)).toBe("zz-unknown");
    expect(keys(orderTemplates([t("zz-unknown"), ...surveys])).at(-1)).toBe("zz-unknown");
  });
});
