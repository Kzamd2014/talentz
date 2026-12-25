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
  it("lists the actions that are left out", () => {
    const { rerender } = render(<SendToTasks kind="change-plan" id="abc" saved count={3} leftOut={["Lunch with Priya"]} />);
    expect(screen.getByTestId("tasks-left-out")).toHaveTextContent("1 action is left out");
    expect(screen.getByText("Lunch with Priya")).toBeInTheDocument();
    rerender(<SendToTasks kind="change-plan" id="abc" saved count={0} leftOut={["Lunch with Priya", "Meet Bo"]} />);
    expect(screen.getByTestId("tasks-left-out")).toHaveTextContent("2 actions are left out");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Lunch with Priya", "Meet Bo"]);
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("asks for a saved plan first", () => {
    render(<SendToTasks kind="action-plan" id="abc" saved={false} count={3} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(/Save the plan first/)).toBeInTheDocument();
  });
});
