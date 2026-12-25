import { describe, expect, it } from "vitest";
import { blockText, parseInline, parseMarkdown, slugify } from "./markdown";

describe("parseMarkdown", () => {
  it("reads headings, paragraphs, lists and notes", () => {
    const blocks = parseMarkdown("Hello\nthere.\n\n## Who sees what?\n\n1. One\n2. **Two**\n\n- a\n- b\n\n> Mind this.\n");
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "heading", "list", "list", "note"]);
    expect(blockText(blocks[0])).toBe("Hello there.");
    expect(blocks[1]).toEqual({ type: "heading", id: "who-sees-what", text: "Who sees what?" });
    expect(blocks[2]).toMatchObject({ ordered: true, items: [[{ text: "One" }], [{ type: "bold", text: "Two" }]] });
    expect(blocks[3]).toMatchObject({ ordered: false });
    expect(blockText(blocks[4])).toBe("Mind this.");
  });

  it("reads bold, code and links in a line", () => {
    expect(parseInline("Use **Save**, `a@b.c` or [this](x.md#y).").map((i) => i.type)).toEqual(["text", "bold", "text", "code", "text", "link", "text"]);
  });

  it.each(["# Title", "### Small", "| a | b |", "```", "<b>hi</b>", "![x](y)", "  - nested", "An **open bold"])("refuses formatting it can't show: %s", (s) => {
    expect(() => parseMarkdown(s)).toThrow();
  });

  it("makes tidy anchors", () => {
    expect(slugify("What you don’t see (and why)")).toBe("what-you-dont-see-and-why");
  });
});
