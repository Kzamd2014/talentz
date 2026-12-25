import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GapChart, nameLines } from "./gap-chart";
import { ScoreDial } from "./score-dial";
import { TrendChart } from "./trend-chart";

describe("ScoreDial (Tremor progress circle)", () => {
  it("reads as one image with the score, and fills in proportion to 5", () => {
    render(<ScoreDial score={3.6} />);
    const dial = screen.getByRole("img", { name: "Overall score 3.60 out of 5" });
    expect(dial).toHaveAttribute("data-value", "3.6");
    expect(dial).toHaveAttribute("data-max", "5");
    expect(dial.querySelectorAll("circle")).toHaveLength(2);
  });

  it("keeps a score above 5 inside the dial", () => {
    render(<ScoreDial score={7} />);
    expect(screen.getByRole("img")).toHaveAttribute("data-value", "5");
  });
});

describe("GapChart (Recharts)", () => {
  const rows = [
    { name: "Workload", score: 2.8, target: 4.2 },
    { name: "Teamwork", score: 4.3, target: 4.2 },
  ];

  it("is hidden from screen readers, since a table holds the numbers", () => {
    render(<GapChart rows={rows} />);
    expect(screen.getByTestId("gap-chart")).toHaveAttribute("aria-hidden", "true");
  });

  it("draws a fixed-width copy for print with each row's gap", () => {
    render(<GapChart rows={rows} />);
    const print = screen.getByTestId("print-gap-chart");
    expect(print.querySelector("svg")).toHaveAttribute("width", "600");
    expect(print).toHaveTextContent("\u22121.40");
    expect(print).toHaveTextContent("+0.10");
    expect(print).toHaveTextContent("Workload");
  });

  it("shows the legend only with the axis", () => {
    const { rerender } = render(<GapChart rows={rows} />);
    expect(screen.getByText("Points below target")).toBeInTheDocument();
    rerender(<GapChart rows={rows} compact showAxis={false} />);
    expect(screen.queryByText("Points below target")).toBeNull();
  });
});

describe("names beside the gap chart", () => {
  it("wraps a long name onto two lines and cuts only what still doesn't fit", () => {
    expect(nameLines("Workload", 15)).toEqual(["Workload"]);
    expect(nameLines("Workload and belonging", 15)).toEqual(["Workload and", "belonging"]);
    expect(nameLines("Understanding why", 15)).toEqual(["Understanding", "why"]);
    expect(nameLines("Communicating and listening", 10)).toEqual(["Communica…"]);
    expect(nameLines("Trust in communicating", 8)).toEqual(["Trust in", "communi…"]);
  });
});

describe("TrendChart (Recharts)", () => {
  it("draws nothing without dates", () => {
    const { container } = render(<TrendChart points={[]} target={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("labels the target and readiness rounds in the legend and the print copy", () => {
    render(
      <TrendChart
        points={[
          { date: "2026-01-10", value: 40 },
          { date: "2026-03-10", value: 55 },
        ]}
        target={70}
        unit="%"
        markers={[{ date: "2026-02-01", label: "Baseline" }]}
      />,
    );
    expect(screen.getByTestId("trend-chart")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Target")).toBeInTheDocument();
    expect(screen.getByText("Readiness round")).toBeInTheDocument();
    const print = screen.getByTestId("print-trend-chart");
    expect(print.querySelector("svg")).toHaveAttribute("width", "600");
    expect(print).toHaveTextContent("Baseline");
    expect(print).toHaveTextContent("Jan 10");
  });
});
