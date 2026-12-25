/**
 * Reads the small part of Markdown that Help guides use: headings, paragraphs,
 * lists, notes, bold, code and links. Anything else is an error, so a guide
 * with formatting the page can't show fails its test instead of reaching a reader.
 */
export type Inline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "code"; text: string }
  | { type: "link"; text: string; href: string };

export type Block =
  | { type: "heading"; id: string; text: string }
  | { type: "paragraph"; content: Inline[] }
  | { type: "note"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] };

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const INLINE = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  const plain = (text: string) => {
    if (!text) return;
    if (/\*\*|`|\]\(/.test(text)) throw new Error(`Formatting left open in: ${source}`);
    out.push({ type: "text", text });
  };
  for (const m of source.matchAll(INLINE)) {
    plain(source.slice(last, m.index));
    if (m[1] !== undefined) out.push({ type: "bold", text: m[1] });
    else if (m[2] !== undefined) out.push({ type: "code", text: m[2] });
    else out.push({ type: "link", text: m[3], href: m[4] });
    last = m.index + m[0].length;
  }
  plain(source.slice(last));
  return out;
}

const UNSUPPORTED = /^(#(?!# )|\||```|<|!\[|---|\s+[-\d])/;

/** Turn a guide's text into blocks. Blocks are separated by blank lines or by a change of kind. */
export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let run: { type: "paragraph" | "note"; lines: string[] } | null = null;
  const flush = () => {
    if (run) blocks.push({ type: run.type, content: parseInline(run.lines.join(" ")) });
    run = null;
  };
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) {
      flush();
      continue;
    }
    if (UNSUPPORTED.test(line)) throw new Error(`Help pages can't show this formatting: ${line}`);
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({ type: "heading", id: slugify(heading[1]), text: heading[1] });
      continue;
    }
    const item = /^(?:(\d+)\.|-) (.+)$/.exec(line);
    if (item) {
      flush();
      const ordered = item[1] !== undefined;
      const previous = blocks.at(-1);
      if (previous?.type === "list" && previous.ordered === ordered) previous.items.push(parseInline(item[2]));
      else blocks.push({ type: "list", ordered, items: [parseInline(item[2])] });
      continue;
    }
    const note = /^> ?(.+)$/.exec(line);
    const type = note ? "note" : "paragraph";
    if (run && run.type !== type) flush();
    run ??= { type, lines: [] };
    run.lines.push(note ? note[1] : line);
  }
  flush();
  return blocks;
}

const inlineText = (content: Inline[]) => content.map((c) => c.text).join("");

/** The words of a block, for search. */
export function blockText(block: Block): string {
  if (block.type === "heading") return block.text;
  if (block.type === "list") return block.items.map(inlineText).join(" ");
  return inlineText(block.content);
}
