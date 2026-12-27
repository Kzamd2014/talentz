import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db";
import { aiClient, getAiSettingsView } from "./ai";
import { helpChat, helpChatAi } from "./help-chat";
import { namesToHide } from "./names-to-hide";
import { isPseudonymous } from "./pseudonyms";

vi.mock("./ai", () => ({ aiClient: vi.fn(), getAiSettingsView: vi.fn() }));
vi.mock("./names-to-hide", () => ({ namesToHide: vi.fn() }));
vi.mock("./pseudonyms", () => ({ isPseudonymous: vi.fn() }));

const db = {} as Db;
const completeJson = vi.fn();
const settings = (provider: "anthropic" | "openai-compatible" | null) => vi.mocked(getAiSettingsView).mockResolvedValue({ provider, baseUrl: null, model: null, hasKey: Boolean(provider) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  settings("anthropic");
  vi.mocked(aiClient).mockResolvedValue({ completeJson });
  vi.mocked(namesToHide).mockResolvedValue(["Priya Shah"]);
  vi.mocked(isPseudonymous).mockResolvedValue(false);
  completeJson.mockResolvedValue(JSON.stringify({ answered: true, answer: "Like this.", steps: [], note: "", guides: [1] }));
});

describe("helpChat", () => {
  it("answers with the organization's AI, looking up names in that organization only", async () => {
    const a = await helpChat(db, "org-a", { question: "How do I remind Priya?", earlier: ["one", "two", "three", "four", 5], page: "nonsense" });
    expect(a).toMatchObject({ kind: "ai" });
    expect(namesToHide).toHaveBeenCalledWith(db, "org-a");
    expect(aiClient).toHaveBeenCalledWith(db, "org-a", undefined);
    const { prompt } = completeJson.mock.calls[0][0];
    expect(prompt).not.toContain("Priya");
    expect(prompt).not.toMatch(/<earlier>[^<]*one/);
  });

  it("leaves it to the built-in answers with no key, in pseudonymous mode, or when the AI fails", async () => {
    vi.mocked(aiClient).mockResolvedValueOnce(null);
    expect(await helpChat(db, "org-a", { question: "How?" })).toBeNull();
    vi.mocked(isPseudonymous).mockResolvedValueOnce(true);
    expect(await helpChat(db, "org-a", { question: "How?" })).toBeNull();
    expect(await helpChat(db, "org-a", { question: { bad: true } })).toBeNull();
    expect(completeJson).not.toHaveBeenCalled();
    completeJson.mockRejectedValueOnce(new Error("down"));
    expect(await helpChat(db, "org-a", { question: "How?" })).toBeNull();
  });
});

describe("helpChatAi", () => {
  it("names the provider only when its AI will answer", async () => {
    expect(await helpChatAi(db, "org-a")).toBe("Claude (Anthropic)");
    settings("openai-compatible");
    expect(await helpChatAi(db, "org-a")).toBe("the service set in Settings");
    vi.mocked(isPseudonymous).mockResolvedValueOnce(true);
    expect(await helpChatAi(db, "org-a")).toBeNull();
    settings(null);
    expect(await helpChatAi(db, "org-a")).toBeNull();
  });
});
