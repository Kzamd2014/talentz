import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SendToTasks } from "./send-to-tasks";

describe("SendToTasks", () => {
  it("offers a file for each tool", () => {
    render(<SendToTasks kind="change-plan" id="abc" saved count={3} />);
    expect(screen.getByRole("link", { name: "Download for Asana" })).toHaveAttribute("href", "/dashboard/task-files/asana/change-plan/abc");
    expect(screen.getByRole("link", { name: "Download for Jira" })).toHaveAttribute("href", "/dashboard/task-files/jira/change-plan/abc");
    expect(screen.queryByTestId("tasks-left-out")).toBeNull();
  });
  it("says how many actions about people are left out", () => {
    const { rerender } = render(<SendToTasks kind="change-plan" id="abc" saved count={3} leftOut={1} />);
    expect(screen.getByTestId("tasks-left-out")).toHaveTextContent("1 action about someone on the stakeholder map is left out");
    rerender(<SendToTasks kind="change-plan" id="abc" saved count={0} leftOut={2} />);
    expect(screen.getByTestId("tasks-left-out")).toHaveTextContent("2 actions about people on the stakeholder map are left out");
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("asks for a saved plan first", () => {
    render(<SendToTasks kind="action-plan" id="abc" saved={false} count={3} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(/Save the plan first/)).toBeInTheDocument();
  });
});
