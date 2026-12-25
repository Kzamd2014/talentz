import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SurveyClosing } from "./survey-closing";

describe("SurveyClosing", () => {
  afterEach(() => vi.unstubAllEnvs());

  // The practitioner in Chicago closed it at the end of Dec 31.
  const closeAt = "2027-01-01T05:59:59.999Z";

  it.each([
    ["America/Chicago", "on=2026-12-31&at=23:59", /31/],
    ["Europe/Berlin", "on=2027-01-01&at=06:59", /1/],
    ["Pacific/Honolulu", "on=2026-12-31&at=19:59", /31/],
  ])("uses the reader's own day and time in %s", (zone, query, day) => {
    vi.stubEnv("TZ", zone);
    render(<SurveyClosing closeAt={closeAt} />);
    expect(screen.getByRole("link", { name: "Add closing date to calendar" })).toHaveAttribute("href", `/calendar/survey-closes.ics?${query}`);
    expect(screen.getByTestId("survey-closing")).toHaveTextContent(/This survey closes on/);
    expect(screen.getByRole("time")).toHaveTextContent(day);
  });
});
