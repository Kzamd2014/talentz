/**
 * The Help guides. Each one is a Markdown file in src/content/help, which is
 * the only copy: edit the file and the page changes. The start of the file
 * says where it appears (see docs/help-guides.md).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Block, blockText, parseMarkdown } from "./markdown";
import type { SearchEntry } from "./search";
import { HELP_SECTIONS, type HelpSectionId } from "./sections";

export type Guide = {
  slug: string;
  title: string;
  summary: string;
  section: HelpSectionId;
  order: number;
  /** Other words people may search for. */
  keywords: string;
  /** Guides to read next. */
  related: string[];
  /** The page in Talentz the guide is about. */
  open: { href: string; label: string } | null;
  blocks: Block[];
};

const FIELDS = ["title", "summary", "section", "order", "keywords", "related", "open"];

export function parseGuide(slug: string, source: string): Guide {
  const parts = /^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]+)$/.exec(source);
  if (!parts) throw new Error(`${slug}.md needs its details between two --- lines at the top.`);
  const meta: Record<string, string> = {};
  for (const line of parts[1].split(/\r?\n/)) {
    const field = /^([a-z]+): (.+)$/.exec(line);
    if (!field || !FIELDS.includes(field[1])) throw new Error(`${slug}.md has a line Help can't read: ${line}`);
    meta[field[1]] = field[2].trim();
  }
  for (const f of ["title", "summary", "section", "order"]) {
    if (!meta[f]) throw new Error(`${slug}.md is missing "${f}".`);
  }
  const section = HELP_SECTIONS.find((s) => s.id === meta.section);
  if (!section) throw new Error(`${slug}.md is in an unknown section: ${meta.section}`);
  const open = meta.open ? /^(\/\S*) (.+)$/.exec(meta.open) : null;
  if (meta.open && !open) throw new Error(`${slug}.md: "open" needs an address, then the words for the link.`);
  return {
    slug,
    title: meta.title,
    summary: meta.summary,
    section: section.id,
    order: Number(meta.order),
    keywords: meta.keywords ?? "",
    related: meta.related ? meta.related.split(",").map((s) => s.trim()) : [],
    open: open ? { href: open[1], label: open[2] } : null,
    blocks: parseMarkdown(parts[2]),
  };
}

const GUIDES_DIR = join(process.cwd(), "src/content/help");

let loaded: Guide[] | undefined;

/** Every guide, in the order the Help page lists them. */
export function listGuides(): Guide[] {
  loaded ??= readdirSync(GUIDES_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseGuide(f.slice(0, -3), readFileSync(join(GUIDES_DIR, f), "utf8")))
    .sort((a, b) => sectionIndex(a) - sectionIndex(b) || a.order - b.order || a.title.localeCompare(b.title));
  return loaded;
}

const sectionIndex = (g: Guide) => HELP_SECTIONS.findIndex((s) => s.id === g.section);

export const getGuide = (slug: string) => listGuides().find((g) => g.slug === slug) ?? null;

/** What the search box looks through. */
export function searchEntries(): SearchEntry[] {
  return listGuides().map((g) => {
    const parts: SearchEntry["parts"] = [{ id: null, heading: "", text: "" }];
    for (const b of g.blocks) {
      if (b.type === "heading") parts.push({ id: b.id, heading: b.text, text: "" });
      else parts[parts.length - 1].text += `${blockText(b)} `;
    }
    return { slug: g.slug, title: g.title, summary: g.summary, keywords: g.keywords, parts };
  });
}
