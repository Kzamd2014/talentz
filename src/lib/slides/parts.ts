/** Slides the survey and change decks share. Sizes are in inches and points. */
import { detailForLeaders } from "@/lib/plan/leaders";
import { dueWords, type PlanProgress, progressWords } from "@/lib/plan/progress";
import type { SummaryPart } from "@/lib/report/summary";
import type { Paragraph, Shape, Slide, TableCell } from "./pptx";
import type { Color } from "./theme";

export const LEFT = 0.6;
export const TOP = 1.7;
export const WIDTH = 12.13;
/** Rows of scores that fit on one slide and stay readable. */
export const ROWS_PER_SLIDE = 8;

export const two = (n: number | null) => (n === null ? "\u2013" : n.toFixed(2));
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Cut at a word, with an ellipsis. The whole text goes in the notes. */
export function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const space = flat.lastIndexOf(" ", max - 1);
  return `${flat.slice(0, space > max * 0.6 ? space : max - 1).replace(/[\s,.;:]+$/, "")}\u2026`;
}

/** Split a list into slides of at most `most`, as evenly as it goes, so the last one isn't left with a single row. */
export function pages<T>(list: T[], most: number): T[][] {
  const out: T[][] = [];
  const size = Math.ceil(list.length / Math.ceil(list.length / most));
  for (let n = 0; n < list.length; n += size) out.push(list.slice(n, n + size));
  return out;
}
/** "Title (2 of 3)" when a slide runs over. */
export const paged = (title: string, n: number, of: number) => (of > 1 ? `${title} (${n + 1} of ${of})` : title);

const line = (text: string, more: Partial<Paragraph["runs"][number]> = {}, after = 0): Paragraph => ({ runs: [{ text, ...more }], after });

/** The dark opening slide: title, what the report says in one breath, and the score as a dial. */
export function cover(input: { title: string; over: string; summary: SummaryPart[]; score: number | null; scoreLabel: string; notes: string }): Slide {
  const dial = { x: 9.35, y: 2.1, w: 3, h: 3 };
  return {
    layout: "cover",
    title: input.title,
    notes: input.notes,
    shapes: [
      { kind: "text", name: "Organization", x: 0.8, y: 0.8, w: 11, h: 0.4, size: 16, color: "accent3", paragraphs: [line(input.over)] },
      {
        kind: "text",
        name: "Summary",
        x: 0.8,
        y: 3.95,
        w: 7.6,
        h: 2.6,
        size: 20,
        color: "accent6",
        paragraphs: [{ runs: input.summary.map((p) => ({ text: p.text, ...(p.strong ? { bold: true, color: "bg1" as const } : {}) })) }],
      },
      ...(input.score === null
        ? []
        : ([
            { kind: "ring", name: "Dial", ...dial, share: input.score / 5, color: "accent2", track: "tx2", width: 20 },
            { kind: "text", name: "Dial label", x: dial.x - 0.5, y: 5.3, w: 4, h: 0.4, size: 16, color: "accent6", paragraphs: [{ align: "ctr", runs: [{ text: input.scoreLabel }] }] },
            {
              kind: "text",
              name: "Overall score",
              ...dial,
              size: 16,
              anchor: "ctr",
              color: "accent3",
              paragraphs: [
                { align: "ctr", runs: [{ text: two(input.score), size: 48, bold: true, color: "bg1", heading: true }] },
                { align: "ctr", runs: [{ text: "out of 5" }] },
              ],
            },
          ] satisfies Shape[])),
    ],
  };
}

export function card(name: string, box: { x: number; y: number; w: number; h: number }, paragraphs: Paragraph[], size = 16, anchor: "t" | "ctr" = "t"): Shape {
  return { kind: "text", name, ...box, size, paragraphs, anchor, fill: "bg1", outline: "bg2:90", shape: "roundRect", pad: 0.25 };
}

/** A big figure with what it is above it and a plain sentence below. */
export const figureCard = (label: string, figure: string, note: string, box: { x: number; y: number; w: number; h: number }): Shape =>
  card(label, box, [
    line(label, { color: "tx2" }, 4),
    { runs: [{ text: figure, size: figure.length > 24 ? 20 : figure.length > 12 ? 26 : 44, bold: true, heading: true }], after: 4 },
    line(note, { size: 14, color: "tx2" }),
  ], 16, "ctr");

/** For the notes: names too long to show whole on the slide. */
export const full = (names: string[], max: number) => names.filter((name) => clip(name, max) !== name.trim()).map((name) => `Full name: ${name}`);

/** Rows as tall as the space allows, up to a comfortable size. */
export const rowHeight = (rows: number) => Math.min(0.56, 4.5 / (rows + 1));

/** Scores against targets (or before and now), as an editable bar chart beside its table. */
export function barsAndTable(input: {
  title: string;
  categories: string[];
  series: { name: string; color: Color; outline?: Color; values: (number | null)[] }[];
  head: string[];
  rows: TableCell[][];
  /** What the figures are, for the spoken descriptions. */
  what: string;
  foot?: string;
  /** Width of each figure column, in inches. */
  figureWidth?: number;
  notes: string;
}): Slide[] {
  const groups = pages(input.categories, ROWS_PER_SLIDE);
  const size = groups[0]?.length ?? 0;
  return groups.map((categories, n) => {
    const from = n * size;
    const rows = input.rows.slice(from, from + size);
    const others = input.head.length - 1;
    const narrow = input.figureWidth ?? 1;
    const tableWidth = 5.5;
    const height = rowHeight(rows.length);
    return {
      layout: "content",
      title: paged(input.title, n, groups.length),
      notes: [input.notes, ...full(categories, 34)].join("\n"),
      shapes: [
        {
          kind: "chart",
          name: "Chart",
          x: LEFT,
          y: TOP - 0.1,
          w: 6.35,
          h: 4.75,
          alt: `Bar chart of ${input.what}. The table on this slide has the same figures.`,
          chart: { kind: "bar", max: 5, categories: categories.map((c) => clip(c, 45)), series: input.series.map((s) => ({ ...s, values: s.values.slice(from, from + size) })) },
        },
        {
          kind: "table",
          name: "Figures",
          x: LEFT + WIDTH - tableWidth,
          y: TOP,
          w: tableWidth,
          h: height * (rows.length + 1),
          columns: [tableWidth - others * narrow, ...Array<number>(others).fill(narrow)],
          head: input.head,
          rows,
          size: rows.length > 6 ? 12 : 14,
          rowHeight: height,
          alt: `Table of ${input.what}.`,
        },
        ...(input.foot ? [{ kind: "text" as const, name: "Note", x: LEFT, y: 6.45, w: WIDTH, h: 0.45, size: 14, color: "tx2" as const, paragraphs: [line(input.foot)] }] : []),
      ],
    };
  });
}

/** `status` is in words, such as "In progress"; empty until someone starts the action. */
export type Action = { title: string; detail?: string; owner?: string; due?: string; status?: string };

/** Saved plan actions as a slide shows them: dates and status in words, no comment counts under 5. */
export function planActions(plan: { content: { items: (Action & { id?: string })[] }; progress: PlanProgress } | null): Action[] {
  return (plan?.content.items ?? []).map((i) => ({
    title: i.title,
    detail: i.detail && detailForLeaders(i.detail),
    owner: i.owner,
    due: i.due && dueWords(i.due),
    status: progressWords(plan!.progress[i.id ?? ""]),
  }));
}

/** Actions as numbered cards, up to five to a slide. Long details are cut on the slide and whole in the notes. */
export function actionSlides(title: string, actions: Action[], intro: string): Slide[] {
  const groups = pages(actions, 5);
  const per = groups[0]?.length ?? 0;
  return groups.map((group, n) => {
    const h = 0.92;
    const step = 1.03;
    return {
      layout: "content",
      title: paged(title, n, groups.length),
      notes: [
        intro,
        ...group.map((a, k) => `${n * per + k + 1}. ${a.title}${a.detail ? `: ${a.detail.replace(/\s+/g, " ").trim()}` : ""}${who(a) ? ` (${who(a)})` : ""}`),
      ].join("\n"),
      shapes: group.flatMap((a, k): Shape[] => {
        const y = TOP + k * step;
        const side = who(a);
        const main = side ? 7.6 : 10.9;
        return [
          { kind: "text", name: `Action ${n * per + k + 1} card`, x: LEFT, y, w: WIDTH, h, size: 12, paragraphs: [], fill: "bg1", outline: "bg2:90", shape: "roundRect" },
          { kind: "text", name: `Number ${n * per + k + 1}`, x: LEFT + 0.25, y: y + (h - 0.56) / 2, w: 0.56, h: 0.56, size: 16, anchor: "ctr", color: "bg1", fill: "accent1", shape: "ellipse", paragraphs: [{ align: "ctr", runs: [{ text: String(n * per + k + 1), bold: true }] }] },
          {
            kind: "text",
            name: `Action ${n * per + k + 1}`,
            x: LEFT + 1.05,
            y: y + 0.05,
            w: main,
            h: h - 0.1,
            size: 14,
            anchor: "ctr",
            paragraphs: [
              line(clip(a.title, side ? 75 : 110), { bold: true, size: 17 }, 2),
              ...(a.detail ? [line(clip(a.detail, side ? 165 : 240), { color: "tx2" })] : []),
            ],
          },
          ...(side
            ? [
                {
                  kind: "text" as const,
                  name: `Who and when ${n * per + k + 1}`,
                  x: LEFT + 9.0,
                  y: y + 0.05,
                  w: 2.9,
                  h: h - 0.1,
                  size: 14,
                  anchor: "ctr" as const,
                  paragraphs: [...(a.owner ? [line(`Who: ${clip(a.owner, 30)}`)] : []), ...(a.due ? [line(`By when: ${clip(a.due, 26)}`, { color: "accent5" })] : []), ...(a.status ? [line(a.status, { bold: true })] : [])],
                },
              ]
            : []),
        ];
      }),
    };
  });
}
const who = (a: Action) => [a.owner ? `Who: ${a.owner}` : "", a.due ? `By when: ${a.due}` : "", a.status ?? ""].filter(Boolean).join(", ");

/** The closing slide: what the figures can and can't say. */
export const readingSlide = (cards: { head: string; text: string }[], notes: string): Slide => {
  const long = cards.some((c) => c.text.length > 350);
  const gap = 0.3;
  const w = (WIDTH - gap * (cards.length - 1)) / cards.length;
  return {
    layout: "content",
    title: "How to read these results",
    notes,
    shapes: cards.map((c, n) => card(c.head, { x: LEFT + n * (w + gap), y: TOP, w, h: long ? 4.9 : 4.2 }, [line(c.head, { bold: true, size: 20, heading: true }, 8), line(c.text)], long ? 15 : 18)),
  };
};
