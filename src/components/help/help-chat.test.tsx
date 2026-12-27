import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chatGuide } from "@/lib/help/chat";
import { listGuides } from "@/lib/help/guides";
import { helpChatAction, helpChatAiAction } from "./chat-actions";
import { HelpChat } from "./help-chat";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/impact" }));
vi.mock("./chat-actions", () => ({ helpChatAction: vi.fn(), helpChatAiAction: vi.fn() }));

const load = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  load.mockResolvedValue({ ok: true, json: async () => listGuides().map(chatGuide) });
  vi.stubGlobal("fetch", load);
});

async function open(ai: boolean) {
  render(<HelpChat ai={ai} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask Help" }));
  await screen.findByRole("button", { name: "What can I do on this page?" });
}
const ask = (q: string) => {
  fireEvent.change(screen.getByRole("textbox", { name: "Your question for Help" }), { target: { value: q } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
};

describe("HelpChat", () => {
  it("answers in the browser when there is no AI, and sends nothing", async () => {
    await open(false);
    expect(screen.getByRole("textbox")).toHaveFocus();
    expect(screen.getByText(/stays in your browser/)).toBeVisible();
    ask("send a reminder");
    expect(await screen.findByTestId("help-chat-answer")).toHaveTextContent("Invite people and send reminders");
    expect(screen.getByRole("link", { name: /^Read the whole guide/ })).toHaveAttribute("href", expect.stringMatching(/^\/help\/invite-people/));
    expect(helpChatAction).not.toHaveBeenCalled();
    expect(helpChatAiAction).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("says where questions go before using the AI, and falls back when it can't answer", async () => {
    vi.mocked(helpChatAiAction).mockResolvedValue("Claude (Anthropic)");
    vi.mocked(helpChatAction).mockResolvedValueOnce({ kind: "ai", blocks: [{ type: "paragraph", content: [{ type: "text", text: "From the AI." }] }], more: [] });
    await open(true);
    expect(screen.getByText(/AI \(Claude \(Anthropic\)\) gets your questions/)).toBeVisible();
    ask("send a reminder");
    expect(await screen.findByText("From the AI.")).toBeVisible();
    vi.mocked(helpChatAction).mockRejectedValueOnce(new Error("offline"));
    ask("send a reminder by email");
    await waitFor(() => expect(screen.getAllByTestId("help-chat-answer")).toHaveLength(2));
    expect(helpChatAction).toHaveBeenLastCalledWith("send a reminder by email", ["send a reminder"], "impact");
  });

  it("closes with Escape, gives focus back and keeps the conversation", async () => {
    await open(false);
    ask("hello");
    await screen.findByText(/What would you like to do/);
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    const button = screen.getByRole("button", { name: "Ask Help" });
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(screen.getByText(/What would you like to do/)).toBeVisible();
  });

  it("offers another try when the guides don't load", async () => {
    load.mockRejectedValueOnce(new Error("offline"));
    render(<HelpChat />);
    fireEvent.click(screen.getByRole("button", { name: "Ask Help" }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(screen.getByRole("textbox")).toHaveFocus();
    expect(await screen.findByRole("button", { name: "What can I do on this page?" })).toBeVisible();
  });

  it("doesn't pass a question about figures on to the AI", async () => {
    vi.mocked(helpChatAiAction).mockResolvedValue("Claude (Anthropic)");
    vi.mocked(helpChatAction).mockResolvedValue(null);
    await open(true);
    ask("What are our lowest scores?");
    await screen.findByTestId("help-chat-none");
    ask("send a reminder");
    await screen.findByTestId("help-chat-answer");
    expect(helpChatAction).toHaveBeenCalledTimes(1);
    expect(helpChatAction).toHaveBeenCalledWith("send a reminder", [], "impact");
  });
});
