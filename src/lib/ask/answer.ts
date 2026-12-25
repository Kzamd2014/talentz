/**
 * Writes the answer to a question from figures the results readers returned.
 * Pure: every number in a sentence or table is copied from those figures, or
 * is the plain difference of two of them, as the results pages show. Nothing
 * here reads the database or calls an AI.
 */
import { STEADY, valueText } from "@/lib/impact/wording";
import type { Measure } from "@/lib/data/adoption";
import type { Results } from "@/lib/data/results";
import type { LoadView } from "@/lib/changes/load";
import { formatGap } from "@/lib/report/gap";
import { type CompetencyScore, compareScores, round2, type Scores } from "@/lib/scoring/score";
import type { Query, Refusal, Source } from "./question";

export type Ready = Extract<Results, { state: "ready" }>;
export type Table = { caption: string; columns: string[]; rows: string[][] };
/** One survey or change's part of the answer, with the page its figures are on. */
export type Part = {
  title: string;
  /** Which round, and how many answered. */
  basis?: string;
  sentences: string[];
  table?: Table;
  notes: string[];
  link: { href: string; label: string };
};
export type Answer =
  | { state: "answered"; /** How the question was read. */ reading: string; parts: Part[]; notes: string[] }
  | { state: "refused"; reason: Refusal; message: string };

/** A round's results, with the round before (or the first one) when movement was asked for. */
export type RoundRead = { source: Source; round: Source["rounds"][number]; results: Ready; skipped: string[]; before?: { label: string; results: Ready } | null };

const two = (n: number) => n.toFixed(2);
const cell = (n: number | null) => (n === null ? "Not shown" : two(n));
export const listOf = (names: string[]) => new Intl.ListFormat("en").format(names);
const signed = (n: number) => (n > 0 ? `+${two(n)}` : n < 0 ? `\u2212${two(-n)}` : "0.00");
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const CAUSE = "Scores show where a group is lower, not why. Ask the group about these areas before you act.";
const HIDDEN_WHY = "too few answers, or showing them could reveal a smaller group";

type Shown = { name: string; scores: Scores };
const shownGroups = (r: Ready): Shown[] => r.groups.flatMap((g) => (g.shown ? [{ name: g.name, scores: g.scores }] : []));
const hiddenGroups = (r: Ready) => r.groups.filter((g) => !g.shown).map((g) => g.name);
const areasOf = (s: Scores) => s.competencies.filter((c) => c.items.length > 0);
const scored = (s: Scores) => areasOf(s).filter((c): c is CompetencyScore & { mean: number } => c.mean !== null);
const byScore = <T extends { name: string }>(list: T[], value: (x: T) => number, order: Query["order"]) =>
  [...list].sort((a, b) => (order === "low" ? value(a) - value(b) : value(b) - value(a)) || a.name.localeCompare(b.name));

const isReadiness = (source: Source) => source.kind === "change";
const page = (read: RoundRead, section: string) => `/dashboard/assessments/${read.round.id}/results#${section}`;

function base(read: RoundRead, section: string, label: string): Part {
  const { source, round, results, skipped } = read;
  const name = round.label && !source.title.includes(round.label) ? `${round.label} round` : source.kind === "change" || source.title !== round.name ? round.name : null;
  return {
    title: source.title,
    basis: `${name ? `${name}, ` : ""}${results.responses} responses`,
    sentences: [],
    notes: [
      ...(skipped.length ? [`${listOf(skipped)} ${skipped.length === 1 ? "is newer but doesn't" : "are newer but don't"} have enough answers to show yet.`] : []),
      ...(results.behind ? [`${results.behind} newer ${results.behind === 1 ? "response isn't" : "responses aren't"} counted yet, to protect anonymity.`] : []),
    ],
    link: { href: page(read, section), label },
  };
}

/** On every answer with group scores, so it says nothing about one group. */
const PARTIAL = "Group scores may leave out some statements to protect anonymity, so a group and everyone may not be scored on the same statements. Small differences can come from that.";

const hiddenNote = (r: Ready) => {
  const hidden = hiddenGroups(r);
  return hidden.length ? [`Hidden to protect anonymity (${HIDDEN_WHY}): ${listOf(hidden)}.`] : [];
};

/** Groups asked for by name that this round doesn't show. One message for every reason, so it doesn't say whether anyone in the group answered. */
const missingGroups = (r: Ready, asked: string[]): string[] =>
  asked
    .filter((name) => !shownGroups(r).some((g) => sameName(g.name, name)))
    .map((name) => `There are no scores to show for ${name} here. To protect anonymity, a group shows only when enough people in it answered and it can't reveal a smaller group.`);

/** One group's areas beside everyone's. */
function groupDetail(read: RoundRead, group: Shown, order: Query["order"]): Part {
  const part = base(read, "groups-heading", "See the group scores");
  const everyone = new Map(areasOf(read.results.scores).map((c) => [c.competencyId, c.mean]));
  const rows = byScore(scored(group.scores), (c) => c.mean, order);
  const overall = group.scores.overall.mean;
  const all = read.results.scores.overall.mean;
  if (overall !== null) part.sentences.push(`${group.name} scores ${two(overall)} of 5 overall${all !== null ? `, against ${two(all)} for everyone` : ""}.`);
  if (rows.length) {
    const picks = rows.slice(0, 2).map((c) => `${c.name} (${two(c.mean)})`);
    part.sentences.push(`${order === "low" ? "Lowest" : "Highest"} there: ${listOf(picks)}.`);
  }
  part.table = {
    caption: `${group.name} beside everyone, ${order === "low" ? "lowest" : "highest"} first`,
    columns: ["Area", group.name, "Everyone", "Difference"],
    rows: rows.map((c) => {
      const mean = everyone.get(c.competencyId) ?? null;
      return [c.name, two(c.mean), cell(mean), mean === null ? "Not shown" : signed(round2(c.mean - mean))];
    }),
  };
  part.notes.push(PARTIAL);
  part.notes.push(CAUSE);
  return part;
}

function groupsPart(read: RoundRead, query: Query): Part {
  const r = read.results;
  const groups = shownGroups(r);
  const asked = query.groups.length ? groups.filter((g) => query.groups.some((n) => sameName(n, g.name))) : groups;
  const area = areasOf(r.scores).find((c) => query.areas.some((a) => sameName(a, c.name)));
  if (query.groups.length === 1 && asked.length === 1 && !area) return groupDetail(read, asked[0], query.order);

  const part = base(read, "groups-heading", "See the group scores");
  if (query.areas.length && !area) {
    part.sentences.push(`${listOf(query.areas)} isn't an area in this survey.`);
    return part;
  }
  const everyone = area ? area.mean : r.scores.overall.mean;
  const what = area ? area.name : isReadiness(read.source) ? "Readiness" : "The overall score";
  if (everyone !== null) {
    part.sentences.push(`${what} is ${two(everyone)} of 5 for everyone${area?.target != null ? `, against a target of ${two(area.target)}` : ""}.`);
  }
  const valueOf = (g: Shown) => (area ? (g.scores.competencies.find((c) => c.competencyId === area.competencyId)?.mean ?? null) : g.scores.overall.mean);
  const ranked = byScore(
    asked.flatMap((g) => {
      const value = valueOf(g);
      return value === null ? [] : [{ ...g, value }];
    }),
    (g) => g.value,
    query.order,
  );
  part.notes.push(...missingGroups(r, query.groups));
  if (!r.groups.length) part.sentences.push("Nobody was given a group in this survey, so there is no breakdown.");
  else if (!ranked.length) part.sentences.push(query.groups.length ? "There are no group scores to show for that." : "No group has scores that can be shown here.");
  else {
    const word = query.order === "low" ? (area || !isReadiness(read.source) ? "lowest" : "least ready") : area || !isReadiness(read.source) ? "highest" : "most ready";
    const first = ranked.filter((g) => g.value === ranked[0].value);
    if (ranked.length === 1) part.sentences.push(`${ranked[0].name} is at ${two(ranked[0].value)}. It is the only group that can be shown for this, so there is nothing to compare it with.`);
    else if (first.length === ranked.length) part.sentences.push(`${listOf(first.map((g) => g.name))} are level at ${two(first[0].value)}.`);
    else {
      const next = ranked[first.length];
      const of = r.groups.some((g) => !g.shown) ? " of the groups shown" : "";
      const lead = first.length > 1 ? `${listOf(first.map((g) => g.name))} are ${word}${of}, level at ${two(first[0].value)}` : `${first[0].name} is ${word}${of}, at ${two(first[0].value)}`;
      part.sentences.push(`${lead}, followed by ${next.name} at ${two(next.value)}.`);
      if (Math.abs(round2(next.value - first[0].value)) < STEADY) part.notes.push("That is a small difference, so don't read much into the order.");
    }
    if (!area) {
      for (const g of first.slice(0, 2)) {
        const picks = byScore(scored(g.scores), (c) => c.mean, query.order).slice(0, 2);
        if (picks.length) part.sentences.push(`${query.order === "low" ? "Lowest" : "Highest"} areas in ${g.name}: ${listOf(picks.map((c) => `${c.name} (${two(c.mean)})`))}.`);
      }
      part.notes.push(CAUSE);
    }
    part.table = {
      caption: `${area ? area.name : "Overall score"} by group, ${query.order === "low" ? "lowest" : "highest"} first`,
      columns: area ? ["Group", "Score", "Against everyone"] : ["Group", "Score", "Against everyone", query.order === "low" ? "Lowest area" : "Highest area"],
      rows: ranked.map((g) => {
        const pick = byScore(scored(g.scores), (c) => c.mean, query.order)[0];
        return [g.name, two(g.value), everyone === null ? "Not shown" : signed(round2(g.value - everyone)), ...(area ? [] : [pick ? `${pick.name} (${two(pick.mean)})` : "Not shown"])];
      }),
    };
  }
  if (ranked.length) part.notes.push(PARTIAL);
  if (!query.groups.length) part.notes.push(...hiddenNote(r));
  return part;
}

function areasPart(read: RoundRead, query: Query): Part {
  const asked = query.groups.length === 1 ? shownGroups(read.results).find((g) => sameName(g.name, query.groups[0])) : undefined;
  if (asked) return groupDetail(read, asked, query.order);
  const part = base(read, "gaps-heading", "See the scores and gaps");
  part.notes.push(...missingGroups(read.results, query.groups));
  const list = byScore(scored(read.results.scores), (c) => c.mean, query.order);
  if (!list.length) {
    part.sentences.push("No area has enough ratings to show a score.");
    return part;
  }
  const gaps = list.filter((c) => c.gap !== null && c.gap > 0).sort((a, b) => b.gap! - a.gap! || a.name.localeCompare(b.name));
  const ends = `${query.order === "low" ? "Lowest" : "Highest"} for everyone: ${listOf(list.slice(0, 2).map((c) => `${c.name} (${two(c.mean)})`))}.`;
  const target = gaps.length
    ? `Furthest below target: ${gaps[0].name}, at ${two(gaps[0].mean)} against a target of ${two(gaps[0].target!)}.`
    : list.some((c) => c.gap !== null)
      ? "Every area with a target is on or above it."
      : query.byGap
        ? "No targets were set for this survey."
        : null;
  part.sentences.push(...(query.byGap ? [target, ends] : [ends, target]).filter((x) => x !== null));
  // Largest shortfall first when the question is about targets; areas without one last.
  const rows = query.byGap ? [...list].sort((a, b) => (b.gap ?? -Infinity) - (a.gap ?? -Infinity) || a.name.localeCompare(b.name)) : list;
  part.table = {
    caption: query.byGap ? "Score by area, furthest below target first" : `Score by area, ${query.order === "low" ? "lowest" : "highest"} first`,
    columns: ["Area", "Score", "Target", "Gap to target"],
    rows: rows.map((c) => [c.name, two(c.mean), c.target === null ? "No target" : two(c.target), c.gap === null ? "No gap" : formatGap(c.gap)]),
  };
  return part;
}

const STATEMENTS = 5;
function statementsPart(read: RoundRead, query: Query): Part {
  const part = base(read, "statements-heading", "See every statement");
  const text = new Map(read.results.items.map((i) => [i.id, i.text]));
  const list = byScore(
    areasOf(read.results.scores).flatMap((c) =>
      c.items.flatMap((i) => (i.suppressed || i.mean === null ? [] : [{ name: text.get(i.itemId) ?? "", area: c.name, mean: i.mean }])),
    ),
    (i) => i.mean,
    query.order,
  ).slice(0, STATEMENTS);
  if (query.groups.length) part.notes.push("Statement scores are for everyone. Talentz doesn't show them by group, to protect anonymity.");
  if (!list.length) {
    part.sentences.push("No statement has enough ratings to show a score.");
    return part;
  }
  part.sentences.push(`The ${query.order === "low" ? "lowest" : "highest"} statement is “${list[0].name}”, at ${two(list[0].mean)} of 5.`);
  part.table = {
    caption: `Statements, ${query.order === "low" ? "lowest" : "highest"} first`,
    columns: ["Statement", "Area", "Score"],
    rows: list.map((i) => [i.name, i.area, two(i.mean)]),
  };
  return part;
}

const moved = (d: number) => (Math.abs(d) < STEADY ? "held about steady" : d > 0 ? "rose" : "fell");
function movementPart(read: RoundRead, query: Query): Part {
  const part = base(read, "change-heading", "See the results");
  if (isReadiness(read.source)) part.link = { href: `/dashboard/assessments/${read.round.id}/readiness`, label: "See how readiness moved" };
  const { before, results } = read;
  if (!before) {
    part.sentences.push(read.source.rounds.length > 1 ? "The earlier round doesn't have enough answers to show, so there is no movement to report." : "There is only one round so far, so there is nothing to compare it with.");
    return part;
  }
  const name = query.groups.length === 1 ? query.groups[0] : null;
  const pick = (r: Ready) => (name ? shownGroups(r).find((g) => sameName(g.name, name))?.scores : r.scores);
  const from = pick(before.results);
  const to = pick(results);
  if (!from || !to) {
    part.sentences.push(`${name} can't be compared between these rounds, because it isn't shown in both.`);
    return part;
  }
  if (query.groups.length > 1) part.notes.push("This is for everyone. Ask about one group at a time to see how it moved.");
  const { overall, rows } = compareScores(from, to);
  const who = name ? `The overall score for ${name}` : "The overall score";
  if (overall.change !== null) {
    const steady = Math.abs(overall.change) < STEADY;
    part.sentences.push(`${who} ${moved(overall.change)}${steady ? "," : ""} from ${two(overall.before!)} to ${two(overall.after!)} (${signed(overall.change)}) since ${before.label}.`);
  }
  const wanted = query.areas.length ? rows.filter((r) => query.areas.some((a) => sameName(a, r.name))) : rows;
  const list = wanted.flatMap((r) => (r.change === null ? [] : [{ ...r, change: r.change }])).sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.name.localeCompare(b.name));
  if (list.length && Math.abs(list[0].change) >= STEADY) part.sentences.push(`${query.areas.length ? "" : "Moved most: "}${list[0].name}, ${list[0].change > 0 ? "up" : "down"} ${two(Math.abs(list[0].change))}.`);
  else if (list.length) part.sentences.push("No area moved by more than a little.");
  part.table = {
    caption: `${name ?? "Everyone"}: change by area, biggest first`,
    columns: ["Area", "Before", "Now", "Change"],
    rows: list.map((r) => [r.name, cell(r.before), cell(r.after), signed(r.change)]),
  };
  if (name) part.notes.push(PARTIAL);
  part.notes.push("Different people may have answered each time, so treat small changes with care.");
  return part;
}

function overviewPart(read: RoundRead, query: Query): Part {
  if (query.groups.length) return groupsPart(read, query);
  const part = areasPart(read, query);
  const overall = read.results.scores.overall.mean;
  part.link = { href: page(read, "overview-heading"), label: "See the results" };
  if (overall !== null) part.sentences.unshift(`${isReadiness(read.source) ? "Readiness" : "The overall score"} is ${two(overall)} of 5.`);
  const groups = byScore(shownGroups(read.results).filter((g) => g.scores.overall.mean !== null), (g) => g.scores.overall.mean!, "low");
  if (groups.length > 1 && groups[0].scores.overall.mean !== groups.at(-1)!.scores.overall.mean)
    part.sentences.push(`By group, ${groups[0].name} is lowest at ${two(groups[0].scores.overall.mean!)} and ${groups.at(-1)!.name} is highest at ${two(groups.at(-1)!.scores.overall.mean!)}.`);
  part.notes.push(...hiddenNote(read.results));
  return part;
}

function themesPart(read: RoundRead): Part {
  const part = base(read, "themes-heading", "Read the comments");
  const { themes } = read.results;
  if (!themes.length) {
    part.sentences.push("There are no comments to show.");
    return part;
  }
  part.sentences.push(`People commented most about ${listOf(themes.slice(0, 2).map((t) => `${t.name} (${t.count})`))}.`);
  part.table = { caption: "Comment themes, most comments first", columns: ["Theme", "Comments"], rows: themes.map((t) => [t.name, String(t.count)]) };
  part.notes.push("Themes are found by keyword, and a comment can be in more than one.");
  return part;
}

/** The part of an answer for one survey round. */
export function roundPart(read: RoundRead, query: Query): Part {
  switch (query.topic) {
    case "groups":
      return groupsPart(read, query);
    case "areas":
      return areasPart(read, query);
    case "statements":
      return statementsPart(read, query);
    case "movement":
      return movementPart(read, query);
    case "themes":
      return themesPart(read);
    default:
      return overviewPart(read, query);
  }
}

/** Surveys or changes side by side, one row each. */
export function comparePart(reads: RoundRead[], query: Query): Part {
  const rows = byScore(
    reads.flatMap((r) => (r.results.scores.overall.mean === null ? [] : [{ name: r.source.title, read: r, value: r.results.scores.overall.mean }])),
    (r) => r.value,
    query.order,
  );
  const changes = query.changesOnly;
  const part: Part = {
    title: changes ? "Change projects side by side" : "Surveys side by side",
    sentences: [],
    notes: ["These surveys may ask different questions of different people, so compare them with care."],
    link: rows.length ? { href: page(rows[0].read, "overview-heading"), label: `See ${rows[0].name}` } : { href: "/dashboard/assessments", label: "See your assessments" },
  };
  if (rows.length === 1) part.sentences.push(`Only ${rows[0].name} has scores to show, at ${two(rows[0].value)} of 5.`);
  else if (rows.length) part.sentences.push(`${rows[0].name} is ${changes ? (query.order === "low" ? "least ready" : "most ready") : query.order === "low" ? "lowest" : "highest"}, at ${two(rows[0].value)} of 5, followed by ${rows[1].name} at ${two(rows[1].value)}.`);
  part.table = {
    caption: `Overall score in the latest round, ${query.order === "low" ? "lowest" : "highest"} first`,
    columns: ["Name", "Round", "Responses", "Overall score"],
    rows: rows.map((r) => [r.name, r.read.round.label ?? r.read.round.name, String(r.read.results.responses), two(r.value)]),
  };
  return part;
}

export function adoptionPart(change: { id: string; title: string }, measures: Measure[]): Part {
  const part: Part = { title: change.title, sentences: [], notes: [], link: { href: `/dashboard/changes/${change.id}/adoption`, label: "See adoption" } };
  const recorded = measures.filter((m) => m.values.length > 0);
  for (const m of recorded) {
    const last = m.values.at(-1)!;
    const first = m.values[0];
    const since = m.values.length > 1 ? `, from ${valueText(first.value, m.unit)} on ${day(first.recordedOn)}` : "";
    part.sentences.push(`${m.name}: ${valueText(last.value, m.unit)} on ${day(last.recordedOn)}${since}. ${m.target === null ? "No target is set." : `The target is ${valueText(m.target, m.unit)}.`}`);
  }
  if (!recorded.length) part.sentences.push(measures.length ? "No figures have been recorded yet." : "No adoption measures have been set up yet.");
  else
    part.table = {
      caption: "Latest adoption figures",
      columns: ["Measure", "Latest", "Target"],
      rows: recorded.map((m) => [m.name, valueText(m.values.at(-1)!.value, m.unit), m.target === null ? "No target" : valueText(m.target, m.unit)]),
    };
  if (recorded.length) part.notes.push("These are figures your organization typed in, not survey answers.");
  return part;
}

export function loadPart(view: LoadView, groups: string[]): Part {
  const part: Part = {
    title: "Change load",
    sentences: [],
    notes: ["This counts changes, not how much work each one is."],
    link: { href: "/dashboard/changes/load", label: "See change load" },
  };
  const wanted = groups.length ? view.groups.filter((g) => groups.some((n) => sameName(n, g.name))) : view.groups;
  const busy = wanted.flatMap((g) => (g.busiest ? [{ name: g.name, ...g.busiest }] : []));
  if (!busy.length) part.sentences.push(groups.length ? `${listOf(groups)} has no overlapping changes that Talentz knows of in the next 12 months.` : "No group Talentz knows of has more than one change at a time in the next 12 months.");
  for (const b of busy.slice(0, 5)) part.sentences.push(`${b.name} has ${b.changes.length} changes at once from ${day(b.from)}: ${listOf(b.changes.map((c) => c.name))}.`);
  if (busy.length)
    part.table = {
      caption: "Groups with several changes at once",
      columns: ["Group", "Changes at once", "From", "To"],
      rows: busy.map((b) => [b.name, String(b.changes.length), day(b.from), b.to ? day(b.to) : "Past 12 months"]),
    };
  for (const b of groups.length ? [] : view.bunches.slice(0, 2)) part.sentences.push(`${listOf(b.goLives.map((g) => g.name))} go live ${b.days === 0 ? "on the same day" : `within ${b.days} ${b.days === 1 ? "day" : "days"} of each other`}.`);
  return part;
}

export function responsesPart(rows: { name: string; round: string | null; responses: number; needed: number | null; /** An ongoing survey with no results yet: its count isn't known, on purpose. */ waiting?: boolean }[]): Part {
  return {
    title: "Responses",
    sentences: rows.slice(0, 2).map((r) => r.waiting ? `${r.name}: stays open as people come and go, so its count isn't shown until results are.` : `${r.name}: ${r.responses} ${r.responses === 1 ? "response" : "responses"}${r.needed ? `. Results show at ${r.needed}` : ""}.`),
    table: { caption: "Responses in the latest round", columns: ["Survey", "Round", "Responses", "Results"], rows: rows.map((r) => [r.name, r.round ?? "Latest", r.waiting ? "Not shown yet" : String(r.responses), r.needed ? `Show at ${r.needed}` : "Showing"]) },
    notes: ["Talentz never shows who has or hasn't answered."],
    link: { href: "/dashboard/assessments", label: "See your assessments" },
  };
}

const ORDER = { low: "lowest first", high: "highest first" } as const;
/** How the question was read, so a wrong guess is easy to spot. */
export function readingText(query: Query, titles: string[]): string {
  const what: Record<Query["topic"], string> = {
    overview: "how things look",
    groups: query.groups.length === 1 && !query.areas.length ? "one group's scores" : `scores by group, ${ORDER[query.order]}`,
    areas: query.byGap ? "scores by area, furthest below target first" : `scores by area, ${ORDER[query.order]}`,
    statements: `scores by statement, ${ORDER[query.order]}`,
    movement: query.sinceStart ? "change since the first round" : "change since the round before",
    compare: `${query.changesOnly ? "change projects" : "surveys"} side by side, ${ORDER[query.order]}`,
    adoption: "adoption figures",
    load: "groups with several changes at once",
    themes: "what comments are about",
    responses: "how many people answered",
  };
  const about = [...query.areas, ...query.groups];
  return `${what[query.topic]}${about.length ? `, for ${listOf(about)}` : ""}${titles.length ? `, in ${listOf(titles)}` : ""}`;
}

export function refusal(reason: Refusal, word?: string): Answer {
  const messages: Record<Refusal, string> = {
    person: "Talentz answers about groups, never about one person. Ask about a group, an area or a change instead.",
    "who-said": "Talentz can't say who answered or who said what. Surveys are anonymous, and that is what lets people be honest. Ask what the comments are about instead.",
    talent: "360 feedback, talent reviews, succession and development plans are about individual people, so they aren't covered here. Open them from the menu.",
    benchmark: "Talentz only has your organization's own figures, so it can't compare you with anyone else. Ask how a survey moved between rounds instead.",
    "unknown-name": `“${word ?? "That"}” isn't a group, survey, area or change Talentz can find here. If it's a person, Talentz answers about groups, never about one person.`,
    unclear: "Talentz couldn't match that to any of its figures. Try naming a survey, a change, a group or an area, or start from one of the examples.",
  };
  return { state: "refused", reason, message: messages[reason] };
}
