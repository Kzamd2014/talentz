import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { score } from "@/lib/scoring/score";
import { buildReport } from "@/lib/feedback/report";
import { FeedbackResultsView } from "@/app/dashboard/assessments/[id]/results/feedback-results-view";
import { FeedbackReport } from "./feedback-report";

vi.mock("@/app/dashboard/assessments/[id]/feedback-actions", () => ({ addGoalFrom360Action: vi.fn() }));

const comps = [{ id: "c1", name: "Listening", targetLevel: 4 }];
const items = [{ id: "i1", competencyId: "c1", type: "rating" as const }];
const raters = (n: number, rating: number) =>
  Array.from({ length: n }, () => ({ groupTag: null, answers: [{ itemId: "i1", rating, dontKnow: false, comment: null }] }));

describe("FeedbackReport", () => {
  it("shows the person's own view beside All raters and each shown group, with themes as names and counts only", () => {
    const results = {
          state: "ready" as const,
          name: "360 feedback P-1",
          responses: 10,
          all: score(comps, items, [...raters(5, 4), ...raters(5, 2)], 5),
          groups: [
            { key: "peer" as const, label: "Peers", scores: score(comps, items, raters(5, 4), 5) },
            { key: "other_raters" as const, label: "Other raters", scores: score(comps, items, raters(5, 2), 5) },
          ],
          self: score(comps, items, raters(1, 5)),
          themes: [{ itemId: "q", question: "What should {name} keep doing?", themes: [{ name: "Listening", count: 5, keywords: ["listen"] }] }],
          items: [{ id: "i1", text: "Kim listens", competencyId: "c1" }],
        };
    render(<FeedbackReport results={results} report={buildReport(results)} name="Kim Lee" you />);
    const table = screen.getByTestId("feedback-table");
    const row = within(table).getByRole("row", { name: /Listening/ });
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["5.00", "3.00", "4.00", "2.00", "4.00", "\u22121.00"]);
    expect(screen.getByText("Listening: 5 comments")).toBeTruthy();
    expect(screen.getByText(/combines the manager and Others/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What should Kim keep doing?" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "You" })).toBeTruthy();
    expect(screen.getByTestId("feedback-gaps").textContent).toContain("Listening: 3.00 against a target of 4.00");
    expect(screen.getByTestId("feedback-blind-spots").textContent).toContain("you rated yourself higher (5.00)");
  });

  it("says results wait for the close", () => {
    render(<FeedbackResultsView results={{ state: "locked", name: "360", responses: 7, needed: 5, open: true }} assessmentId="a" person={{ label: "Kim" }} />);
    expect(screen.getByRole("heading", { name: "Results show when the 360 closes" })).toBeTruthy();
  });
});
