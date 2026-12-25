import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { searchEntries } from "@/lib/help/guides";
import { HelpSearch } from "./help-search";

describe("HelpSearch", () => {
  it("shows matches in place of the list, and the list again when cleared", () => {
    render(
      <HelpSearch entries={searchEntries()}>
        <p>All guides</p>
      </HelpSearch>,
    );
    const box = screen.getByRole("searchbox", { name: "Search the guides" });
    expect(screen.getByText("All guides")).toBeVisible();
    fireEvent.change(box, { target: { value: "send a reminder" } });
    expect(screen.getByText("All guides")).not.toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(/guides? for “send a reminder”/);
    expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "/help/invite-people");
    fireEvent.change(box, { target: { value: "zebra" } });
    expect(screen.getByRole("status")).toHaveTextContent("No guide mentions “zebra”");
    fireEvent.change(box, { target: { value: "" } });
    expect(screen.getByText("All guides")).toBeVisible();
  });
});
