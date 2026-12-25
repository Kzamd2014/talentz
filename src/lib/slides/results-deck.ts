/**
 * Survey results as slides for leaders. Built only from SharedFigures, the
 * same figures a share link shows, so the 5-response floor, the group rules
 * and the leaders' limits all hold: no comments or quotes, no statement
 * figures, and no theme count under 5, on the slides, in the chart data or in
 * the notes.
 */
import type { SharedFigures } from "@/lib/data/shares";
import type { ExtraFigure } from "@/lib/privacy/extras";
import { bandRows, HIDDEN_CHOICES, percent, signedScore, WHAT_THE_SCORE_IS } from "@/lib/report/extras";
import { formatGap } from "@/lib/report/gap";
import { resultsLimits } from "@/lib/report/limits";
import { type Action, actionSlides, barsAndTable, cap, card, clip, cover, figureCard, full, LEFT, paged, pages, plural, readingSlide, rowHeight, ROWS_PER_SLIDE, TOP, two, WIDTH } from "./parts";
import type { Deck, Slide, TableCell } from "./pptx";

export type ResultsDeckInput = SharedFigures & { orgName: string; plan: Action[]; publishedQuestions: boolean; extras?: ExtraFigure[] };

const GROUPS_PER_SLIDE = 6;
const THEMES_PER_SLIDE = 10;
const OTHER_THEME = "Other comments";
const PLURALS = { competency: "competencies", theme: "themes", section: "sections" };
const signed = (n: number | null) => (n === null ? "\u2013" : n > 0 ? `+${n.toFixed(2)}` : n < 0 ? `\u2212${(-n).toFixed(2)}` : "No change");
const orange = (gap: number | null): TableCell => (gap === null ? "\u2013" : { text: formatGap(gap), bold: true, ...(gap > 0 ? { color: "accent5" } : {}) });

export function resultsDeck(r: ResultsDeckInput): Deck {
  const slides: Slide[] = [
    cover({
      title: r.name,
      over: `${r.orgName}${r.round > 1 ? `, round ${r.round}` : ""}`,
      summary: r.summary,
      score: r.overall,
      scoreLabel: "Overall score",
      notes: `Results of ${r.name}, from ${plural(r.responses, "response", "responses")}. Scores are averages on a 1 to 5 scale, where 5 is \u201cStrongly agree\u201d.`,
    }),
    ...glance(r),
    ...scores(r),
    ...extras(r),
    ...change(r),
    ...groups(r),
    ...themes(r),
    ...(r.plan.length ? actionSlides("What we plan to do", r.plan, "The action plan as last saved. The full text of each action:") : []),
    readingSlide(
      [
        { head: "The scale", text: "Scores are averages from 1 to 5, where 5 is \u201cStrongly agree\u201d. \u201cDon\u2019t know\u201d answers are left out. A gap with a minus sign is below its target." },
        { head: "The limits", text: resultsLimits(r.publishedQuestions) },
        { head: "Anonymity", text: "Nothing is shown for fewer than 5 people, or for a group small enough to single anyone out. Comments stay with the person who ran the survey." },
      ],
      "Say this before the discussion: the figures start a conversation, they don\u2019t end one.",
    ),
  ];
  return { title: r.name, footer: clip(`${r.name} \u00b7 ${r.orgName}`, 120), slides };
}

type Scored = { name: string; mean: number; target: number | null; gap: number | null };
const scored = (r: SharedFigures) => r.sections.filter((s): s is Scored => s.mean !== null);

function glance(r: ResultsDeckInput): Slide[] {
  const list = scored(r);
  if (r.overall === null || !list.length) return [];
  const byScore = [...list].sort((a, b) => b.mean - a.mean || a.name.localeCompare(b.name));
  const high = byScore[0];
  const low = byScore[byScore.length - 1];
  const met = r.gaps.filter((g) => g.gap <= 0).length;
  const w = 3.843;
  const box = (n: number) => ({ x: LEFT + n * (w + 0.3), y: TOP, w, h: 2.1 });
  const half = (WIDTH - 0.3) / 2;
  return [
    {
      layout: "content",
      title: "The results at a glance",
      notes: "Start with the overall score, then what is going well, then where to focus. The next slides show each area.",
      shapes: [
        figureCard("Overall score", two(r.overall), "out of 5", box(0)),
        figureCard("People who answered", String(r.responses), "Their answers are anonymous", box(1)),
        r.gaps.length
          ? figureCard("At or above target", `${met} of ${r.gaps.length}`, `${PLURALS[r.label]} with a target`, box(2))
          : figureCard(cap(PLURALS[r.label]), String(r.sections.length), "No targets were set", box(2)),
        ...(list.length > 1
          ? [
              card("Highest score", { x: LEFT, y: TOP + 2.4, w: half, h: 2 }, [
                { runs: [{ text: "Highest score", color: "accent1", bold: true }], after: 4 },
                { runs: [{ text: clip(high.name, 70), size: 24, bold: true, heading: true }], after: 4 },
                { runs: [{ text: `${two(high.mean)} out of 5` }] },
              ], 16, "ctr"),
              r.gaps.length && r.gaps[0].gap > 0
                ? card("Largest gap", { x: LEFT + half + 0.3, y: TOP + 2.4, w: half, h: 2 }, [
                    { runs: [{ text: "Largest gap to target", color: "accent5", bold: true }], after: 4 },
                    { runs: [{ text: clip(r.gaps[0].name, 70), size: 24, bold: true, heading: true }], after: 4 },
                    { runs: [{ text: `${two(r.gaps[0].mean)} out of 5, ${two(r.gaps[0].gap)} below target` }] },
                  ], 16, "ctr")
                : card("Lowest score", { x: LEFT + half + 0.3, y: TOP + 2.4, w: half, h: 2 }, [
                    { runs: [{ text: "Lowest score", color: "accent5", bold: true }], after: 4 },
                    { runs: [{ text: clip(low.name, 70), size: 24, bold: true, heading: true }], after: 4 },
                    { runs: [{ text: `${two(low.mean)} out of 5` }] },
                  ], 16, "ctr"),
            ]
          : []),
      ],
    },
  ];
}

/** Every section, largest gap first, then by lowest score. */
function scores(r: ResultsDeckInput): Slide[] {
  if (!r.sections.length) return [];
  const list = [...r.sections].sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity) || (a.mean ?? Infinity) - (b.mean ?? Infinity) || a.name.localeCompare(b.name));
  const targets = list.some((s) => s.target !== null);
  const worst = r.gaps[0];
  const title = !worst
    ? `Scores by ${r.label}, lowest first`
    : worst.gap > 0
      ? `${clip(worst.name, 80)} is furthest below its target`
      : `Every ${r.label} with a target is at or above it`;
  const dash = list.some((s) => s.mean === null) ? " A dash means there is no score to show." : "";
  return barsAndTable({
    title,
    categories: list.map((s) => s.name),
    series: [
      { name: "Score", color: "accent1", values: list.map((s) => s.mean) },
      ...(targets ? [{ name: "Target", color: "accent4" as const, outline: "accent5" as const, values: list.map((s) => s.target) }] : []),
    ],
    head: [cap(r.label), "Score", ...(targets ? ["Target", "Gap"] : [])],
    rows: list.map((s) => [clip(s.name, 42), two(s.mean), ...(targets ? [two(s.target), orange(s.gap)] : [])]),
    what: `the score${targets ? " and target" : ""} out of 5 for each ${r.label}`,
    foot: targets ? "Largest gap first. A minus sign means below target. Targets are starting points, not benchmarks." : undefined,
    notes: `Score${targets ? " and target" : ""} for each ${r.label}, from ${plural(r.responses, "response", "responses")}. To change the look of the chart, select it and use Chart Design.${dash}`,
  });
}

/** One slide for each recommend or choice question that has something to show. */
function extras(r: ResultsDeckInput): Slide[] {
  return (r.extras ?? []).flatMap((q): Slide[] => {
    if (q.state !== "ready") return [];
    const rows = q.type === "choice" ? q.options : q.bands ? bandRows(q.bands) : [];
    const height = rowHeight(rows.length);
    const hidden = rows.some((x) => x.count === null);
    const top = q.type === "recommend" ? TOP + 2.3 : TOP;
    return [
      {
        layout: "content",
        title: q.type === "recommend" ? `Recommend score: ${signedScore(q.score)}` : clip(q.text, 90),
        notes: [`The question: ${q.text}`, ...(q.type === "recommend" ? [WHAT_THE_SCORE_IS] : []), ...(hidden ? [HIDDEN_CHOICES] : []), `From ${plural(q.from, "response", "responses")}, everyone together.`, ...full(rows.map((x) => x.label), 90)].join("\n"),
        shapes: [
          ...(q.type === "recommend" ? [figureCard(clip(q.text, 110), signedScore(q.score), "on a scale from \u2212100 to +100", { x: LEFT, y: TOP, w: WIDTH, h: 2 })] : []),
          ...(rows.length
            ? [
                {
                  kind: "table" as const,
                  name: "Answers",
                  x: LEFT,
                  y: top,
                  w: WIDTH,
                  h: height * (rows.length + 1),
                  columns: [WIDTH - 4, 2, 2],
                  head: ["Answer", "People", "Share"],
                  rows: rows.map((x): TableCell[] => [clip(x.label, 90), x.count === null ? "Not shown" : String(x.count), x.count === null ? "\u2013" : `${percent(x.count, q.from)}%`]),
                  size: rows.length > 6 ? 12 : 14,
                  rowHeight: height,
                  alt: `Table of how many people gave each answer to: ${clip(q.text, 120)}`,
                },
              ]
            : []),
          ...(hidden
            ? [{ kind: "text" as const, name: "Note", x: LEFT, y: 6.45, w: WIDTH, h: 0.45, size: 14, color: "tx2" as const, paragraphs: [{ runs: [{ text: "Not shown: fewer than 5 people, or it would give away a choice that had fewer." }] }] }]
            : []),
        ],
      },
    ];
  });
}

function change(r: ResultsDeckInput): Slide[] {
  const c = r.change;
  if (c.state !== "ready") return [];
  const by = c.overall.change;
  const title =
    by === null ? `What changed since round ${c.round}` : by === 0 ? `The overall score is the same as in round ${c.round}` : `The overall score is ${by > 0 ? "up" : "down"} ${two(Math.abs(by))} since round ${c.round}`;
  const rows = [{ name: "Overall", ...c.overall }, ...c.rows];
  return barsAndTable({
    title,
    categories: rows.map((x) => x.name),
    series: [
      { name: `Round ${c.round}`, color: "accent3", outline: "accent1", values: rows.map((x) => x.before) },
      { name: "Now", color: "accent1", values: rows.map((x) => x.after) },
    ],
    head: [cap(r.label), `Round ${c.round}`, "Now", "Change"],
    rows: rows.map((x) => [x.name === "Overall" ? { text: x.name, bold: true } : clip(x.name, 42), two(x.before), two(x.after), { text: signed(x.change), bold: true }]),
    what: `scores out of 5 in round ${c.round} and now`,
    foot: `Round ${c.round} had ${plural(c.responses, "response", "responses")}, this one ${r.responses}. The people who answered may differ, so read small changes with care.`,
    notes: `Change is this round minus round ${c.round}. A dash means that ${r.label} wasn\u2019t in both rounds, or had no score.`,
  });
}

function groups(r: ResultsDeckInput): Slide[] {
  if (!r.groups.length || !r.sections.length) return [];
  const parts = pages(r.groups, GROUPS_PER_SLIDE).flatMap((g) => pages(r.sections, ROWS_PER_SLIDE).map((s) => ({ g, s })));
  return parts.map(({ g, s }, n) => {
    const height = rowHeight(s.length);
    const first = 3.4;
    const each = (WIDTH - first) / (g.length + 1);
    return {
      layout: "content",
      title: paged("Scores by group", n, parts.length),
      notes: [
        "Look for where a group needs something different, not for who is best. Small differences between groups may not mean much. A dash means there is no score to show.",
        ...full(s.map((x) => x.name), 60),
        ...full(g.map((x) => x.name), 28),
      ].join("\n"),
      shapes: [
        {
          kind: "table",
          name: "Scores by group",
          x: LEFT,
          y: TOP,
          w: WIDTH,
          h: height * (s.length + 1),
          columns: [first, ...Array<number>(g.length + 1).fill(each)],
          head: [cap(r.label), `Everyone (${r.responses})`, ...g.map((x) => `${clip(x.name, 28)} (${x.responses})`)],
          rows: s.map((row) => [
            clip(row.name, 60),
            ...[row.mean, ...g.map((x) => x.sections[row.name] ?? null)].map((mean): TableCell => {
              const below = mean !== null && row.target !== null && mean < row.target;
              return below ? { text: `${two(mean)} (below)`, fill: "bg2", color: "accent5", bold: true } : two(mean);
            }),
          ]),
          size: s.length > 6 ? 12 : 14,
          rowHeight: height,
          alt: `Table of scores by ${r.label} for everyone and each group that can be shown.`,
        },
        {
          kind: "text",
          name: "Note",
          x: LEFT,
          y: 6.3,
          w: WIDTH,
          h: 0.6,
          size: 14,
          color: "tx2",
          paragraphs: [
            {
              runs: [
                {
                  text: `Responses in brackets.${r.gaps.length ? " (below) means below target." : ""}${r.hiddenGroups.length ? ` Not shown, to protect anonymity: ${clip(r.hiddenGroups.join(", "), 160)}.` : ""}`,
                },
              ],
            },
          ],
        },
      ],
    };
  });
}

function themes(r: ResultsDeckInput): Slide[] {
  if (!r.themes.length) return [];
  const top = r.themes.find((t) => t.count !== null && t.name !== OTHER_THEME);
  const most = top && r.themes.every((t) => t.name === OTHER_THEME || t === top || (t.count ?? 0) < top.count!);
  const list = pages(r.themes, THEMES_PER_SLIDE);
  return list.map((group, n) => ({
    layout: "content",
    title: paged(most ? `People wrote most about ${top.name.toLowerCase()}` : "What people wrote about", n, list.length),
    notes: "Comment themes and how many comments fell under each. A comment can fall under more than one theme. The comments themselves are not in this file.",
    shapes: [
      ...group.map((t, k) =>
        card(
          t.name,
          { x: LEFT + (k % 2) * ((WIDTH + 0.3) / 2), y: TOP + Math.floor(k / 2) * 0.92, w: (WIDTH - 0.3) / 2, h: 0.78 },
          [{ runs: [{ text: clip(t.name, 45), bold: true, size: 17 }, { text: `   ${t.count === null ? "Fewer than 5 comments" : plural(t.count, "comment", "comments")}`, size: 14, color: "tx2" }] }],
          16,
          "ctr",
        ),
      ),
      {
        kind: "text",
        name: "Note",
        x: LEFT,
        y: 6.45,
        w: WIDTH,
        h: 0.4,
        size: 14,
        color: "tx2",
        paragraphs: [{ runs: [{ text: "A comment can fall under more than one theme." }] }],
      },
    ],
  }));
}
