import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { SurveyList } from "./survey-list";

const surveys = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `Survey ${i}`, round: 1, createdAt: new Date("2026-06-01T00:00:00Z") }));

test("shows the five newest surveys and folds the older ones away", () => {
  render(<SurveyList surveys={surveys(7)} />);
  expect(within(screen.getByTestId("manager-surveys")).getAllByRole("link")).toHaveLength(5);
  const older = screen.getByText("2 older surveys").closest("details")!;
  expect(older.open).toBe(false);
  expect([...older.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Survey 5", "Survey 6"]);
});

test("has nothing to fold away with five or fewer", () => {
  render(<SurveyList surveys={surveys(5)} />);
  expect(screen.queryByText(/older/)).toBeNull();
});
