import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChartFigure } from "./charts";

describe("ChartFigure", () => {
  it("shows a chart-only note in chart view and hides it in table view", () => {
    render(
      <ChartFigure
        title="Score by theme"
        summary="Average score out of 5 for each theme."
        chartNote="The orange line marks the target."
        chart={<div />}
        printChart={<div />}
        table={<table />}
      />,
    );
    const caption = screen.getByText(/Average score out of 5/);
    expect(caption).toHaveTextContent("The orange line marks the target.");
    fireEvent.click(screen.getByRole("button", { name: "Show as table" }));
    expect(caption).toHaveTextContent("Average score out of 5 for each theme.");
    expect(caption).not.toHaveTextContent("orange line");
  });
});
