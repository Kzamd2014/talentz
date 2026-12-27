import { beforeEach, expect, it, vi } from "vitest";
import * as data from "@/lib/data/help-chat";
import { DB, expectRedirect, signIn, signOut } from "@/test/actions";
import { helpChatAction, helpChatAiAction } from "./chat-actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/help-chat", () => ({ helpChat: vi.fn(), helpChatAi: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

it("needs a signed-in practitioner", async () => {
  signOut();
  await expectRedirect(helpChatAction("How?", [], null), "/sign-in");
  await expectRedirect(helpChatAiAction(), "/sign-in");
  expect(data.helpChat).not.toHaveBeenCalled();
  expect(data.helpChatAi).not.toHaveBeenCalled();
});

it("uses the practitioner's own organization", async () => {
  await helpChatAction("How?", ["Why?"], "impact");
  expect(data.helpChat).toHaveBeenCalledWith(DB, "org-a", { question: "How?", earlier: ["Why?"], page: "impact" });
  await helpChatAiAction();
  expect(data.helpChatAi).toHaveBeenCalledWith(DB, "org-a");
});
