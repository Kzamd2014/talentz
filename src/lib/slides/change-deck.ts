/**
 * A change report as slides for leaders. Built only from ChangeReport, which
 * the report page shows: readiness from rounds with 5 or more responses and
 * never by group, no comments, and the stakeholder map only when the
 * practitioner included it. A round under the floor says so, without a count.
 */
import type { ChangeReport, ReportMeasure } from "@/lib/data/change-report";
import { sizeWord } from "@/lib/affected/validate";
import { STAGE_WORDS, STAGES } from "@/lib/changes/plan";
import { LEVEL_WORDS, readinessLevel } from "@/lib/readiness/view";
import { READINESS_LIMITS } from "@/lib/report/limits";
import type { SummaryPart } from "@/lib/report/summary";
import { influenceWord, supportWord } from "@/lib/stakeholders/validate";
import { planActions, actionSlides, barsAndTable, clip, cover, full, LEFT, paged, pages, readingSlide, rowHeight, TOP, two, WIDTH } from "./parts";
import type { Deck, Slide, TableCell } from "./pptx";

const PEOPLE_PER_SLIDE = 8;
const GROUPS_PER_SLIDE = 8;
const VALUES_IN_TABLE = 8;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const num = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
const withUnit = (n: number, unit: string | null) => (unit === "%" ? `${num(n)}%` : unit ? `${num(n)} ${unit}` : num(n));
const level = (score: number | null) => {
  const found = readinessLevel(score);
  return found ? LEVEL_WORDS[found] : "Not enough ratings";
};
const signed = (n: number | null) => (n === null ? "\u2013" : n > 0 ? `+${n.toFixed(2)}` : n < 0 ? `\u2212${(-n).toFixed(2)}` : "No change");
const roundName = (r: ChangeReport["rounds"][number]) => r.label ?? r.name;

export function changeDeck(r: ChangeReport, orgName: string): Deck {
  const slides: Slide[] = [
    cover({
      title: r.name,
      over: `${orgName} \u00b7 Change report`,
      summary: summary(r),
      score: r.latest?.overall ?? null,
      scoreLabel: "Overall readiness",
      notes: [`Where ${r.name} stands: readiness, adoption and the plan.`, ...(r.description ? [r.description.replace(/\s+/g, " ").trim()] : [])].join("\n"),
    }),
    ...rounds(r),
    ...movement(r),
    ...areas(r),
    ...affected(r.affected),
    ...r.adoption.filter((m) => m.values.length).map((m) => adoption(m, r.markers)),
    ...STAGES.flatMap((stage) =>
      actionSlides(
        `The plan: ${STAGE_WORDS[stage].toLowerCase()}`,
        planActions(r.plan && { ...r.plan, content: { items: r.plan.content.items.filter((i) => i.stage === stage) } }),
        "The change plan as last saved. The full text of each action:",
      ),
    ),
    ...people(r.stakeholders ?? []),
    readingSlide(
      [
        { head: "The scale", text: "Scores are averages from 1 to 5. Talentz reads 4 or more as ready, 3 to 4 as getting there, and under 3 as not ready yet." },
        { head: "The limits", text: READINESS_LIMITS },
        { head: "Anonymity", text: "Readiness shows only for rounds with at least 5 responses, and never by group. Comments are not in this report." },
      ],
      "Say this before the discussion: the figures start a conversation, they don\u2019t end one.",
    ),
  ];
  return { title: r.name, footer: clip(`${r.name} \u00b7 ${orgName}`, 120), slides };
}

function summary(r: ChangeReport): SummaryPart[] {
  const dates = `Started ${day(r.startDate)}${r.goLiveDate ? `, going live ${day(r.goLiveDate)}` : ""}. `;
  if (!r.latest) return [{ text: `${dates}No readiness round has 5 or more responses yet.` }];
  return [{ text: `${dates}In the ${r.latest.round} round, ${r.latest.responses} people answered. Overall readiness: ` }, { text: level(r.latest.overall), strong: true }, { text: "." }];
}

/** Overall readiness in each round, once there is more than one. */
function rounds(r: ChangeReport): Slide[] {
  if (r.rounds.length < 2 || !r.latest) return [];
  const score = (x: ChangeReport["rounds"][number]) => (x.state === "ready" ? x.overall : null);
  return barsAndTable({
    title: "Readiness round by round",
    categories: r.rounds.map(roundName),
    series: [{ name: "Overall readiness", color: "accent1", values: r.rounds.map(score) }],
    head: ["Round", "Overall", "Reads as"],
    rows: r.rounds.map((x) => [clip(roundName(x), 36), x.state === "ready" ? two(x.overall) : "Hidden", x.state === "ready" ? level(x.overall) : "Under 5 responses"]),
    figureWidth: 1.35,
    what: "overall readiness out of 5 in each round",
    foot: "Rounds are in order, oldest first. The people who answered may differ between rounds.",
    notes: "How readiness has moved. A round with fewer than 5 responses is hidden to protect the people who answered.",
  });
}

/** By area, between the last two rounds, when both can be shown. */
function movement(r: ChangeReport): Slide[] {
  const step = r.steps.at(-1);
  if (step?.state !== "ready") return [];
  const name = (id: string) => {
    const found = r.rounds.find((x) => x.id === id);
    return found ? roundName(found) : "";
  };
  const [from, to] = [name(step.from), name(step.to)];
  const by = step.overall.change;
  const rows = [step.overall, ...step.rows];
  return barsAndTable({
    title: by === null || by === 0 ? `What moved since ${clip(from, 50)}` : `Overall readiness is ${by > 0 ? "up" : "down"} ${two(Math.abs(by))} since ${clip(from, 50)}`,
    categories: rows.map((x) => x.name),
    series: [
      { name: from, color: "accent3", outline: "accent1", values: rows.map((x) => x.before) },
      { name: to, color: "accent1", values: rows.map((x) => x.after) },
    ],
    head: ["Area", "Before", "After", "Change"],
    rows: rows.map((x) => [x === step.overall ? { text: x.name, bold: true } : clip(x.name, 42), two(x.before), two(x.after), { text: signed(x.change), bold: true }]),
    what: `scores out of 5 by area, in the ${from} round and the ${to} round`,
    foot: `Before is ${clip(from, 40)}, after is ${clip(to, 40)}. The people who answered may differ, so read small changes with care.`,
    notes: "A dash means that area wasn\u2019t in both rounds, or had no score.",
  });
}

function areas(r: ChangeReport): Slide[] {
  const list = r.latest?.dimensions ?? [];
  if (!r.latest || !list.length) return [];
  const targets = list.some((d) => d.target !== null);
  const low = list[0];
  return barsAndTable({
    title: low.score !== null && list.length > 1 ? `${clip(low.name, 60)} has the lowest score, at ${two(low.score)}` : "Readiness by area",
    categories: list.map((d) => d.name),
    series: [
      { name: "Score", color: "accent1", values: list.map((d) => d.score) },
      ...(targets ? [{ name: "Target", color: "accent4" as const, outline: "accent5" as const, values: list.map((d) => d.target) }] : []),
    ],
    head: ["Area", "Score", ...(targets ? ["Target"] : []), "Reads as"],
    rows: list.map((d) => [clip(d.name, 34), two(d.score), ...(targets ? [two(d.target)] : []), level(d.score)]),
    figureWidth: targets ? 1.15 : 1.35,
    what: `readiness${targets ? " and targets" : ""} out of 5 by area in the ${r.latest.round} round`,
    foot: `The ${clip(r.latest.round, 40)} round, lowest area first.${targets ? " Targets are starting points, not benchmarks." : ""}`,
    notes: `From ${r.latest.responses} responses. A dash means there is no score or target to show.`,
  });
}

/** The groups the change affects, as the practitioner recorded them. */
function affected(list: ChangeReport["affected"]): Slide[] {
  const groups = pages(list, GROUPS_PER_SLIDE);
  return groups.map((group, n) => {
    const height = rowHeight(group.length);
    return {
      layout: "content",
      title: paged("Who is affected, and how much", n, groups.length),
      notes: ["The project team\u2019s own judgment of each group, most affected first. None of it comes from survey answers.", ...full(group.map((g) => g.group), 50), ...group.filter((g) => g.most.length > 2).map((g) => `What changes most for ${g.group}: ${g.most.join(", ")}.`)].join("\n"),
      shapes: [
        {
          kind: "table",
          name: "Groups",
          x: LEFT,
          y: TOP,
          w: WIDTH,
          h: height * (group.length + 1),
          columns: [4.03, 1.8, 1.8, 4.5],
          head: ["Group", "About how many", "Size", "What changes most"],
          rows: group.map((g): TableCell[] => [clip(g.group, 50), g.people === null ? "Not recorded" : num(g.people), { text: sizeWord(g.size), bold: g.size === 3 }, g.most.length > 2 ? `${g.most.slice(0, 2).join(", ")} and ${g.most.length - 2} more` : g.most.join(", ")]),
          size: 14,
          rowHeight: height,
          alt: "Table of the groups this change affects, about how many people are in each, how much changes and what changes most.",
        },
        { kind: "text", name: "Note", x: LEFT, y: 6.4, w: WIDTH, h: 0.45, size: 14, color: "tx2", paragraphs: [{ runs: [{ text: "The project team\u2019s own judgment, not survey answers." }] }] },
      ],
    };
  });
}

function adoption(m: ReportMeasure, markers: ChangeReport["markers"]): Slide {
  const latest = m.values.at(-1)!;
  const reached = m.target !== null && latest.value >= m.target;
  const values = m.values.slice(-VALUES_IN_TABLE);
  const height = rowHeight(values.length);
  const now = `${withUnit(latest.value, m.unit)} on ${day(latest.date)}`;
  const standing = m.target === null ? `Latest: ${now}.` : reached ? `Latest: ${now}. The target of ${withUnit(m.target, m.unit)} is reached.` : `Latest: ${now}, ${withUnit(m.target - latest.value, m.unit)} below the target of ${withUnit(m.target, m.unit)}.`;
  return {
    layout: "content",
    title: `Adoption: ${m.name}`,
    notes: [standing, ...(m.values.length > values.length ? [`Every value: ${m.values.map((v) => `${day(v.date)}: ${withUnit(v.value, m.unit)}`).join("; ")}.`] : []), ...(markers.length ? [`Readiness rounds: ${markers.map((x) => `${x.label} (${day(x.date)})`).join(", ")}.`] : [])].join("\n"),
    shapes: [
      {
        kind: "chart",
        name: "Chart",
        x: LEFT,
        y: TOP,
        w: 7.7,
        h: 4.6,
        alt: `Line chart of ${m.name} over time. ${standing}`,
        chart: {
          kind: "line",
          dates: m.values.map((v) => v.date),
          suffix: m.unit === "%" ? "%" : undefined,
          series: [
            { name: "Actual", color: "accent1", values: m.values.map((v) => v.value) },
            ...(m.target === null ? [] : [{ name: "Target", color: "accent2" as const, dashed: true, values: m.values.map(() => m.target) }]),
          ],
        },
      },
      {
        kind: "table",
        name: "Values",
        x: 8.7,
        y: TOP,
        w: 4.03,
        h: height * (values.length + 1),
        columns: [2.03, 2],
        head: ["Date", "Value"],
        rows: values.map((v) => [day(v.date), withUnit(v.value, m.unit)]),
        size: 14,
        rowHeight: height,
        alt: `Table of ${values.length < m.values.length ? `the last ${values.length} values` : "values"} for ${m.name}, oldest first.`,
      },
      { kind: "text", name: "Where it stands", x: LEFT, y: 6.4, w: WIDTH, h: 0.5, size: 16, paragraphs: [{ runs: [{ text: standing, bold: true, ...(m.target !== null && !reached ? { color: "accent5" as const } : {}) }] }] },
    ],
  };
}

function people(list: NonNullable<ChangeReport["stakeholders"]>): Slide[] {
  const order = [...list].sort((a, b) => Number(b.focus) - Number(a.focus) || b.influence - a.influence || a.support - b.support || a.name.localeCompare(b.name));
  const groups = pages(order, PEOPLE_PER_SLIDE);
  return groups.map((group, n) => {
    const height = rowHeight(group.length);
    return {
      layout: "content",
      title: paged("Where stakeholders stand", n, groups.length),
      notes: ["This slide names people. Check who will see the file before you share it.", ...full(group.map((s) => s.name), 70)].join("\n"),
      shapes: [
        {
          kind: "table",
          name: "Stakeholders",
          x: LEFT,
          y: TOP,
          w: WIDTH,
          h: height * (group.length + 1),
          columns: [5.83, 2.1, 2.3, 1.9],
          head: ["Name or role", "Influence", "Where they stand", "Focus"],
          rows: group.map((s): TableCell[] => [
            { text: clip(s.name, 70), bold: s.focus },
            influenceWord(s.influence),
            supportWord(s.support),
            s.focus ? { text: "Focus", bold: true, color: "accent5" } : "",
          ]),
          size: 14,
          rowHeight: height,
          alt: "Table of stakeholders, their influence and where they stand.",
        },
        { kind: "text", name: "Note", x: LEFT, y: 6.4, w: WIDTH, h: 0.45, size: 14, color: "tx2", paragraphs: [{ runs: [{ text: "Focus marks people with high influence who don\u2019t support the change yet." }] }] },
      ],
    };
  });
}
