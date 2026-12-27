import { describe, expect, it } from "vitest";
import { chatAnswer, chatGuide, chatTerms, starters } from "./chat";
import { listGuides } from "./guides";
import { blockText } from "./markdown";

const guides = listGuides().map(chatGuide);
const ask = (q: string, page: string | null = null) => chatAnswer(guides, q, page);
const slug = (q: string, page: string | null = null) => {
  const a = ask(q, page);
  return a.kind === "guide" ? a.guide.slug : a.kind;
};

describe("chatAnswer", () => {
  it.each([
    ["Hi, can you please tell me how to send a reminder?", "invite-people"],
    ["How do I invite people?", "invite-people"],
    ["Why are my results hidden?", "anonymity"],
    ["Who can see my answers?", "answer-a-survey"],
    ["What can managers see?", "manager-view"],
    ["How do I run a survey again?", "close-and-rerun"],
    ["I want to download slides for my boss", "share-a-report"],
    ["how do I add my own AI key", "ai-settings"],
    ["whats a 9-box", "nine-box"],
    ["How do I make someone an owner?", "invite-colleagues"],
    ["How do I delete a survey?", "close-and-rerun"],
    ["add a question to my survey", "create-a-survey"],
    ["how do I compare two rounds", "read-results"],
    ["Why can't I see any scores?", "anonymity"],
  ])("finds the right guide for: %s", (q, expected) => {
    expect(slug(q)).toBe(expected);
  });

  it("gives the matching part of the guide word for word, up to the next heading", () => {
    const a = ask("How do I send a reminder?");
    if (a.kind !== "guide") throw new Error(a.kind);
    expect(a.part).not.toBeNull();
    expect(a.blocks.length).toBeGreaterThan(0);
    expect(a.blocks.some((b) => b.type === "heading")).toBe(false);
    const text = guides.find((g) => g.slug === a.guide.slug)!.blocks.map(blockText);
    for (const b of a.blocks) expect(text).toContain(blockText(b));
  });

  it("knows which page the reader is on", () => {
    expect(slug("What can I do on this page?", "change-load")).toBe("change-load");
    expect(slug("help me with this", "change-load")).toBe("change-load");
    // A question about something else is still about that.
    expect(slug("how do I send a reminder from here", "change-load")).toBe("invite-people");
  });

  it("never comes back empty for a whole guide", () => {
    for (const g of guides) {
      const a = ask("what is this page?", g.slug);
      expect(a.kind === "guide" && a.blocks.length, g.slug).toBeTruthy();
    }
  });

  it("leaves questions about figures to the results pages", () => {
    expect(slug("What are our lowest scores?")).toBe("results");
    expect(slug("Which groups are least ready?")).toBe("results");
    expect(slug("How do we share our results?")).toBe("share-a-report");
  });

  it("answers small talk, and says when the guides don't cover it", () => {
    expect(slug("Hello!")).toBe("hello");
    expect(slug("ok thank you")).toBe("thanks");
    expect(slug("What's the weather in Lisbon?")).toBe("none");
    expect(slug("best pizza recipe dough")).toBe("none");
    expect(slug("???")).toBe("none");
  });
});

describe("chatTerms", () => {
  it("drops the words people use to be polite", () => {
    expect(chatTerms("Hi, could you please tell me how I close a survey?")).toEqual(["close", "survey"]);
    expect(chatTerms("can you help me?")).toEqual([]);
  });
});

describe("starters", () => {
  it("only asks what the guides answer, on every kind of page", () => {
    for (const page of [null, "impact"]) for (const forPractitioners of [true, false]) for (const q of starters(page, forPractitioners)) expect(ask(q, page).kind, q).toBe("guide");
  });
});
