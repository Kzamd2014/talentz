import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChannelPanel } from "./channel-panel";

vi.mock("../channel-actions", () => ({ previewChannelAction: vi.fn(), setChannelRemindersAction: vi.fn() }));

describe("ChannelPanel", () => {
  it("in the demo, offers only the preview, with no switch to post", () => {
    render(<ChannelPanel assessmentId="a" on={false} service="Slack" demo />);
    expect(screen.getByTestId("channel-demo")).toHaveTextContent("The demo posts nothing");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Preview the messages" })).toBeInTheDocument();
  });

  it("otherwise has the switch and the preview", () => {
    render(<ChannelPanel assessmentId="a" on service="Teams" />);
    expect(screen.getByRole("checkbox", { name: "Also remind in the team channel" })).toBeChecked();
    expect(screen.queryByTestId("channel-demo")).toBeNull();
  });
});
