import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExploreRound, ExploreView } from "@/lib/data/explore";
import { ResultsExplorer } from "./explorer";

const views: ExploreView[] = [
  {
    key: "everyone",
    label: "Everyone",
    responses: 12,
    overall: 3.5,
    sections: [
      {
        id: "c1",
        name: "Clarity",
        target: 4,
        mean: 3.5,
        gap: 0.5,
        statements: [
          { id: "i1", text: "I know what is expected of me.", mean: 3.6, rated: 12, suppressed: false },
          { id: "i2", text: "Priorities are clear.", mean: null, rated: 0, suppressed: true },
        ],
      },
    ],
  },
  {
    key: "group:Ops",
    label: "Ops",
    responses: 7,
    overall: 3.2,
    sections: [{ id: "c1", name: "Clarity", target: 4, mean: 3.2, gap: 0.8, statements: [] }],
  },
];

const rounds: ExploreRound[] = [
  {
    id: "r1",
    round: 1,
    views: { everyone: { responses: 10, overall: 3, sections: { Clarity: 3 } } },
  },
];

function renderExplorer() {
  render(<ResultsExplorer label="theme" views={views} hiddenGroups={["Fin"]} rounds={rounds} lockedRounds={[2]} />);
}

describe("ResultsExplorer", () => {
  it("opens a section to show its statements, for everyone", () => {
    renderExplorer();
    const toggle = screen.getByRole("button", { name: /Clarity/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("list", { name: "Statements in Clarity" });
    expect(within(list).getByText("I know what is expected of me.")).toBeInTheDocument();
    expect(within(list).getByText("Too few answers to show")).toBeInTheDocument();
  });

  it("switches to a group: section averages only, and explains why", () => {
    renderExplorer();
    fireEvent.click(screen.getByRole("radio", { name: /Ops/ }));
    expect(screen.queryByRole("button", { name: /Clarity/ })).toBeNull();
    expect(screen.getByTestId("explorer-group-note")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-summary")).toHaveTextContent("Ops: 7 responses, overall 3.20 of 5");
    // Round 1 had no Ops figures, so there's nothing to compare the group with.
    expect(screen.getByTestId("explorer-no-round-group")).toBeInTheDocument();
  });

  it("compares with an earlier round, or not at all", () => {
    renderExplorer();
    expect(screen.getByTestId("explorer-summary")).toHaveTextContent("+0.50 since round 1");
    expect(screen.getByRole("columnheader", { name: "Change since round 1" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Compare with"), { target: { value: "" } });
    expect(screen.queryByRole("columnheader", { name: "Change since round 1" })).toBeNull();
  });

  it("names what isn't offered", () => {
    renderExplorer();
    expect(screen.getByTestId("explorer-hidden-groups")).toHaveTextContent("Fin");
    expect(screen.getByTestId("explorer-locked-rounds")).toHaveTextContent("Round 2");
  });
});
