import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { score } from "@/lib/scoring/score";
import { FeedbackResultsView } from "./feedback-results-view";

const comps = [{ id: "c1", name: "Listening", targetLevel: 4 }];
const items = [{ id: "i1", competencyId: "c1", type: "rating" as const }];
const raters = (n: number, rating: number) =>
  Array.from({ length: n }, () => ({ groupTag: null, answers: [{ itemId: "i1", rating, dontKnow: false, comment: null }] }));

describe("FeedbackResultsView", () => {
  it("shows the person's own view beside All raters and each shown group, with themes as names and counts only", () => {
    render(
      <FeedbackResultsView
        results={{
          state: "ready",
          name: "360 feedback P-1",
          responses: 10,
          all: score(comps, items, [...raters(5, 4), ...raters(5, 2)], 5),
          groups: [
            { key: "peer", label: "Peers", scores: score(comps, items, raters(5, 4), 5) },
            { key: "other_raters", label: "Other raters", scores: score(comps, items, raters(5, 2), 5) },
          ],
          self: score(comps, items, raters(1, 5)),
          themes: [{ itemId: "q", question: "What should Kim keep doing?", themes: [{ name: "Listening", count: 5, keywords: ["listen"] }] }],
          items: [{ id: "i1", text: "Kim listens", competencyId: "c1" }],
        }}
      />,
    );
    const table = screen.getByTestId("feedback-table");
    const row = within(table).getByRole("row", { name: /Listening/ });
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["5.00", "3.00", "4.00", "2.00", "4.00", "\u22121.00"]);
    expect(screen.getByText("Listening: 5 comments")).toBeTruthy();
    expect(screen.getByText(/combines the manager and Others/)).toBeTruthy();
  });

  it("says results wait for the close", () => {
    render(<FeedbackResultsView results={{ state: "locked", name: "360", responses: 7, needed: 5, open: true }} />);
    expect(screen.getByRole("heading", { name: "Results show when the 360 closes" })).toBeTruthy();
  });
});
