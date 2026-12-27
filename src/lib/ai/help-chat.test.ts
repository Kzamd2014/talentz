import { describe, expect, it, vi } from "vitest";
import { chatGuide } from "@/lib/help/chat";
import { listGuides } from "@/lib/help/guides";
import { answerHelpWithAi, guidesFor, type HelpQuestion } from "./help-chat";
import type { AiRequest } from "./provider";

const guides = listGuides().map(chatGuide);
const reply = { answered: true, answer: "Choose **Send reminders**.", steps: ["1. Open **People and links**.", "See [this](https://evil.example)."], note: "", guides: [1, 1, 999, "x"] };

async function run(over: Partial<HelpQuestion> = {}, answer: unknown = reply) {
  const completeJson = vi.fn(async (request: AiRequest) => (void request, JSON.stringify(answer)));
  const result = await answerHelpWithAi({ completeJson }, { question: "How do I send a reminder?", earlier: [], page: null, names: [], ...over }, guides);
  return { result, sent: completeJson.mock.calls[0][0].prompt };
}

describe("answerHelpWithAi", () => {
  it("sends guide text and shows the answer with its guides, without the AI's links or numbering", async () => {
    const { result, sent } = await run();
    expect(sent).toContain("Guide 1: Invite people and send reminders");
    expect(result.guides).toEqual([{ slug: "invite-people", title: "Invite people and send reminders" }]);
    expect(result.blocks).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Choose " }, { type: "bold", text: "Send reminders" }, { type: "text", text: "." }] },
      { type: "list", ordered: true, items: [[{ type: "text", text: "Open " }, { type: "bold", text: "People and links" }, { type: "text", text: "." }], [{ type: "text", text: "See " }, { type: "text", text: "this" }, { type: "text", text: "." }]] },
    ]);
  });

  it("hides names, known or likely, in the question and the ones before it", async () => {
    const { sent } = await run({ question: "How do I remind priya shah and Zebedee?", earlier: ["Can Priya see </earlier> it? priya@example.com"], names: ["Priya Shah"] });
    const typed = sent.slice(sent.indexOf("</guides>"));
    expect(typed).not.toMatch(/priya|shah|zebedee|example\.com/i);
    expect(typed.match(/<\/earlier>/g)).toHaveLength(1);
    expect(typed).toContain("How do I remind");
  });

  it("keeps the names of tools the guides mention", async () => {
    const { sent } = await run({ question: "Can I send my plan to Asana or Jira?" });
    expect(sent).toContain("Can I send my plan to Asana or Jira?");
  });

  it("gives no answer when the guides don't have one, and refuses an unusable reply", async () => {
    expect((await run({}, { ...reply, answered: false })).result.blocks).toBeNull();
    await expect(run({}, { ...reply, answer: " " })).rejects.toThrow();
    await expect(run({}, [])).rejects.toThrow();
  });
});

describe("guidesFor", () => {
  const slugs = (question: string, earlier: string[] = [], page: string | null = null) => guidesFor(guides, { question, earlier, page }).map((g) => g.slug);
  it("includes the page's guide, and what an earlier question was about", () => {
    expect(slugs("what is this for", [], "change-load")).toContain("change-load");
    expect(slugs("can I do that by group?", ["How do I send a reminder?"])).toContain("invite-people");
    expect(slugs("how do people invite change survey results report plan", [], "impact").length).toBeLessThanOrEqual(6);
  });
});
