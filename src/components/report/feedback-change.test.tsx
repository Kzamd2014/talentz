import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FeedbackComparison } from "@/lib/data/reruns";
import { FeedbackChange } from "./feedback-change";

const row = (name: string, before: number | null, after: number | null) => ({
  name,
  before,
  after,
  change: before === null || after === null ? null : Math.round((after - before) * 100) / 100,
});
const ready: Extract<FeedbackComparison, { state: "ready" }> = {
  state: "ready",
  round: 1,
  responses: 12,
  groupsLeftOut: true,
  sets: [
    { key: "all", label: "All raters", overall: row("Overall", 3, 3.5), rows: [row("Listening", 3, 3.5), row("Coaching", null, 4)] },
    { key: "peer", label: "Peers", overall: row("Overall", 3, 4), rows: [row("Listening", 3, 4), row("Coaching", null, 4)] },
    { key: "self", label: "Own view", overall: row("Overall", 4, 3), rows: [row("Listening", 4, 3), row("Coaching", null, 3)] },
  ],
};

describe("FeedbackChange", () => {
  it("puts every figure in a table, with group and own-view change beside all raters", () => {
    render(<FeedbackChange comparison={ready} />);
    const table = screen.getByRole("table", { name: "Change in average since round 1, by competency" });
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Competency", "All raters, round 1", "All raters, now", "All raters, change", "Peers, change", "Own view, change"]);
    const listening = within(table).getByRole("row", { name: /Listening/ });
    expect(within(listening).getAllByRole("cell").map((c) => c.textContent)).toEqual(["3.00", "3.50", "+0.50", "+1.00", "-1.00"]);
    expect(within(table).getByRole("row", { name: /Coaching/ }).textContent).toContain("–");
    expect(screen.getByText(/only when it had enough answers to show on its own in both rounds/)).toBeTruthy();
    // The bars repeat the table, so screen readers skip them.
    expect(screen.getByTestId("feedback-change-bars").getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByTestId("feedback-change-plan")).toBeNull();
  });

  it("speaks to the person on their own page", () => {
    render(<FeedbackChange comparison={ready} you />);
    expect(screen.getByRole("columnheader", { name: "Your own view, change" })).toBeTruthy();
  });

  it("links practitioners to the development plan, with each goal's change", () => {
    render(<FeedbackChange comparison={ready} plan={{ href: "/dashboard/plans/p1", goals: ["Listening", "Delegating"] }} />);
    const plan = screen.getByTestId("feedback-change-plan");
    expect(plan.textContent).toContain("Listening: all raters' change +0.50");
    expect(plan.textContent).toContain("Delegating: not measured in this 360");
    expect(within(plan).getByRole("link", { name: "Open the development plan" }).getAttribute("href")).toBe("/dashboard/plans/p1");
  });

  it("explains when the earlier round had no report", () => {
    render(<FeedbackChange comparison={{ state: "withheld", round: 2 }} />);
    expect(screen.getByTestId("feedback-change-withheld").textContent).toContain("Round 2 had no report");
    expect(screen.queryByRole("table")).toBeNull();
  });
});
