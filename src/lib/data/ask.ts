/**
 * Answers a practitioner's plain-language question from figures they can
 * already open in Talentz. Nothing is saved, neither question nor answer.
 *
 * Privacy rules:
 * - Survey figures come only from getResults, so the anonymity floor, the
 *   subtraction checks and the steps an open survey moves in all hold. No new
 *   mix of responses is ever scored: a group's figures are the ones its own
 *   results page shows, and surveys are never added together.
 * - Only the surveys an answer needs are read, since reading an open survey
 *   counts as showing its figures.
 * - 360s, talent reviews and succession are never read: they are about one
 *   person at a time. Comment text is never returned, only theme counts.
 * - The catalog a question is matched against holds names, never figures.
 *   Groups on access codes only are left out of it, as in change load.
 * - An AI provider, if the organization has one, is asked only when the rules
 *   can't read a question in full. It gets the question and lists of names,
 *   with people's names hidden, and picks from them (src/lib/ai/ask.ts). It
 *   never gets a figure and never writes any of the answer. It isn't used in
 *   pseudonymous mode: hiding a listed name would show that it is listed.
 * Practitioners only.
 */
import { and, asc, desc, eq, isNotNull, ne } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, change, competency, invite, person, stakeholder, team, user } from "@/db/schema";
import { adoptionPart, type Answer, comparePart, loadPart, type Part, readingText, type Ready, refusal, responsesPart, type RoundRead, roundPart } from "@/lib/ask/answer";
import { type Catalog, type Query, QUESTION_LIMIT, readQuestion, type Source } from "@/lib/ask/question";
import { readQuestionWithAi } from "@/lib/ai/ask";
import type { AiClient } from "@/lib/ai/provider";
import { listMeasures } from "./adoption";
import { aiClient } from "./ai";
import { getChangeLoad } from "./change-load";
import { isPseudonymous } from "./pseudonyms";
import { getResults } from "./results";

/** At most this many surveys or changes in one answer. */
export const MAX_PARTS = 4;
const MAX_COMPARED = 12;

export async function askCatalog(db: Db, orgId: string): Promise<Catalog> {
  const [surveys, changes, areas, tags, teams, mapped] = await Promise.all([
    db
      .select({ id: assessment.id, name: assessment.name, label: assessment.roundLabel, parent: assessment.parentAssessmentId, changeId: assessment.changeId })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey"), ne(assessment.status, "draft")))
      .orderBy(asc(assessment.createdAt), asc(assessment.name)),
    db.select({ id: change.id, name: change.name }).from(change).where(eq(change.orgId, orgId)).orderBy(desc(change.startDate), asc(change.name)),
    db
      .select({ id: assessment.id, name: competency.name })
      .from(competency)
      .innerJoin(assessment, eq(assessment.id, competency.assessmentId))
      .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey"), ne(assessment.status, "draft")))
      .orderBy(asc(competency.position)),
    db
      .selectDistinct({ name: invite.groupTag })
      .from(invite)
      .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
      .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey"), eq(invite.kind, "email"), isNotNull(invite.groupTag))),
    db.select({ name: team.name, tags: team.groupTags }).from(team).where(eq(team.orgId, orgId)),
    // The groups on stakeholder maps, never the people on them.
    db.selectDistinct({ name: stakeholder.group }).from(stakeholder).where(and(eq(stakeholder.orgId, orgId), isNotNull(stakeholder.group))),
  ]);

  const byId = new Map(surveys.map((s) => [s.id, s]));
  const rootOf = (id: string) => {
    const seen = new Set<string>();
    let at = id;
    for (let parent = byId.get(at)?.parent; parent && byId.has(parent) && !seen.has(parent); parent = byId.get(at)?.parent) {
      seen.add(at);
      at = parent;
    }
    return at;
  };
  const sources = new Map<string, Source & { newest: number }>(
    changes.map((c) => [`change:${c.id}`, { key: `change:${c.id}`, kind: "change", id: c.id, title: c.name, rounds: [], areas: [], newest: -1 }]),
  );
  surveys.forEach((s, n) => {
    const root = s.changeId ? null : rootOf(s.id);
    const key = s.changeId ? `change:${s.changeId}` : `survey:${root}`;
    const source = sources.get(key) ?? { key, kind: "survey" as const, id: root!, title: s.name, rounds: [], areas: [], newest: n };
    if (source.kind === "survey") source.title = s.name;
    source.rounds.push({ id: s.id, name: s.name, label: s.label });
    for (const a of areas) if (a.id === s.id && !source.areas.includes(a.name)) source.areas.push(a.name);
    source.newest = n;
    sources.set(key, source);
  });
  const names = (list: (string | null)[]) => {
    const seen = new Map<string, string>();
    for (const name of list) if (name?.trim() && !seen.has(name.trim().toLowerCase())) seen.set(name.trim().toLowerCase(), name.trim());
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  };
  return {
    sources: [...sources.values()].sort((a, b) => b.newest - a.newest).map(({ key, kind, id, title, rounds, areas }) => ({ key, kind, id, title, rounds, areas })),
    groups: names([...[...tags, ...mapped].map((t) => t.name), ...teams.flatMap((t) => [t.name, ...t.tags])]),
  };
}

/** The newest round with results to show, and the names of newer ones that are still locked. */
async function latestRead(db: Db, orgId: string, source: Source, query: Query): Promise<RoundRead | null> {
  const rounds = source.rounds;
  const named = rounds.findIndex((r) => r.id === query.round);
  const skipped: string[] = [];
  for (let n = named >= 0 && query.topic !== "movement" ? named : rounds.length - 1; n >= 0; n--) {
    const results = await getResults(db, orgId, rounds[n].id);
    if (results.state !== "ready") {
      if (n === named) return null;
      skipped.push(rounds[n].label ?? rounds[n].name);
      continue;
    }
    const read: RoundRead = { source, round: rounds[n], results, skipped };
    if (query.topic !== "movement") return read;
    const from = named >= 0 && named < n ? named : query.sinceStart ? 0 : n - 1;
    const earlier = from >= 0 && from < n ? await getResults(db, orgId, rounds[from].id) : null;
    return { ...read, before: earlier?.state === "ready" ? { label: rounds[from].label ? `the ${rounds[from].label} round` : `“${rounds[from].name}”`, results: earlier as Ready } : null };
  }
  return null;
}

const single = (titles: string[], what: string): Answer => ({ state: "refused", reason: "unclear", message: `${what}${titles.length ? ` (${titles.join(", ")})` : ""}` });

export async function answerQuery(db: Db, orgId: string, catalog: Catalog, query: Query): Promise<Answer> {
  const chosen = catalog.sources.filter((s) => query.sources.includes(s.key) || s.rounds.some((r) => r.id === query.round));
  const titles = chosen.map((s) => s.title);
  const answered = (parts: Part[], notes: string[] = []): Answer => ({ state: "answered", reading: readingText(query, titles), parts, notes });

  if (query.topic === "load") return answered([loadPart(await getChangeLoad(db, orgId), query.groups)]);

  if (query.topic === "adoption") {
    const changes = (chosen.length ? chosen : catalog.sources).filter((s) => s.kind === "change");
    const read = await Promise.all(changes.map(async (c) => ({ change: c, measures: (await listMeasures(db, orgId, c.id)) ?? [] })));
    // Unless a change was named, leave out those with nothing recorded.
    const shown = chosen.length ? read : read.filter((r) => r.measures.some((m) => m.values.length));
    if (!shown.length) return single(titles, "No change project there has adoption figures yet. Add a measure from a change project's Adoption page.");
    const notes = query.groups.length ? ["Adoption figures aren't kept by group, so these are for the whole change."] : [];
    return answered(shown.slice(0, MAX_PARTS).map((r) => adoptionPart(r.change, r.measures)), notes);
  }

  let sources = (chosen.length ? chosen : catalog.sources).filter((s) => s.rounds.length > 0);
  if (!chosen.length && query.changesOnly && sources.some((s) => s.kind === "change")) sources = sources.filter((s) => s.kind === "change");
  if (!sources.length) return single(titles, titles.length ? "No survey has been opened there yet, so there are no scores to answer from" : "No survey has been opened yet, so there are no scores to answer from.");

  if (query.topic === "responses") {
    const rows = await Promise.all(
      sources.slice(0, MAX_COMPARED).map(async (s) => {
        const round = s.rounds.find((r) => r.id === query.round) ?? s.rounds.at(-1)!;
        const r = await getResults(db, orgId, round.id);
        return r.state === "not-found" ? null : { name: s.title, round: round.label, responses: r.responses, needed: r.state === "locked" ? r.needed : null, waiting: r.state === "locked" && Boolean(r.ongoing) };
      }),
    );
    return answered([responsesPart(rows.filter((r) => r !== null))], query.groups.length ? ["Response counts are for the whole survey, not one group."] : []);
  }

  const limit = query.topic === "compare" ? MAX_COMPARED : MAX_PARTS;
  const reads: RoundRead[] = [];
  let left = 0;
  for (const source of sources) {
    // Stop reading once there is enough: a survey nobody asked about stays unread.
    if (reads.length === limit) {
      left++;
      continue;
    }
    const read = await latestRead(db, orgId, source, query);
    if (read) reads.push(read);
  }
  if (!reads.length) return single(titles, "Not enough people have answered yet to show any scores there. Results show once the survey has enough responses to keep people anonymous.");
  const notes = left ? [`This covers the ${limit} newest. Name another survey or change to ask about it.`] : [];
  if (query.topic === "compare") return answered([comparePart(reads, query)], notes);
  // A group or area that only some surveys have: leave out the ones that don't.
  const has = (r: RoundRead) =>
    (!query.areas.length || r.results.scores.competencies.some((c) => query.areas.includes(c.name))) &&
    (!query.groups.length || r.results.groups.some((g) => query.groups.some((n) => n.toLowerCase() === g.name.toLowerCase())));
  const fitting = chosen.length ? reads : reads.filter(has);
  return answered((fitting.length ? fitting : reads.slice(0, 1)).map((r) => roundPart(r, query)), notes);
}

export type Asked = { ok: true; answer: Answer; /** Words the rules didn't use. */ unused: string[]; readBy: "rules" | "ai"; notice?: string } | { ok: false; error: string };

const AI_FAILED = "The AI couldn't help just now, so Talentz read this with its own rules.";

/** Names to notice in a question, and to hide from the AI: the people list, stakeholder maps, and everyone who signs in. */
async function namesToHide(db: Db, orgId: string): Promise<string[]> {
  const [people, mapped, users] = await Promise.all([
    db.select({ name: person.name }).from(person).where(eq(person.orgId, orgId)),
    db.select({ name: stakeholder.name, owner: stakeholder.actionOwner }).from(stakeholder).where(eq(stakeholder.orgId, orgId)),
    db.select({ name: user.name }).from(user).where(eq(user.organizationId, orgId)),
  ]);
  return [...people.map((p) => p.name), ...mapped.flatMap((s) => [s.name, s.owner ?? ""]), ...users.map((u) => u.name)].filter(Boolean);
}

/** The survey or change with this id, or that has it as a round. */
export const sourceFor = (catalog: Catalog, id: unknown): Source | null =>
  (typeof id === "string" && catalog.sources.find((s) => (s.kind === "change" && s.id === id) || s.rounds.some((r) => r.id === id))) || null;

/** Keep a question that names no survey or change to the one it was asked from. */
function within(query: Query, about: Source | null, id: unknown): Query {
  if (!about || query.sources.length || query.topic === "compare" || query.topic === "load") return query;
  // "What changed" runs up to the newest round; anything else is about the round it was asked from.
  const round = query.round ?? (query.topic === "movement" ? null : (about.rounds.find((r) => r.id === id)?.id ?? null));
  return { ...query, sources: [about.key], round };
}

export async function ask(db: Db, orgId: string, input: unknown, opts: { client?: AiClient; timeoutMs?: number; about?: unknown } = {}): Promise<Asked> {
  const question = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  if (!question) return { ok: false, error: "Type a question first." };
  if (question.length > QUESTION_LIMIT) return { ok: false, error: `Keep your question under ${QUESTION_LIMIT} characters.` };
  const [catalog, pseudonymous] = await Promise.all([askCatalog(db, orgId), isPseudonymous(db, orgId)]);
  // In pseudonymous mode, an answer mustn't show whether a name is on a list.
  const names = pseudonymous ? [] : await namesToHide(db, orgId);
  const about = sourceFor(catalog, opts.about);
  let reading = readQuestion(question, catalog, names, about);
  let readBy: "rules" | "ai" = "rules";
  let notice: string | undefined;
  // The AI is asked only about what the rules couldn't read. What they refuse for privacy stays refused.
  if (!pseudonymous && catalog.sources.length && (reading.ok ? reading.unused.length : reading.reason === "unclear")) {
    const ai = await aiClient(db, orgId, opts.client);
    if (ai) {
      try {
        reading = await readQuestionWithAi(ai, { question, names, unused: reading.unused ?? [], ...(reading.ok ? { rules: reading.query } : {}) }, catalog, opts.timeoutMs);
        readBy = "ai";
      } catch (error) {
        console.error("AI question reading failed:", error instanceof Error ? error.message : "unknown error");
        notice = AI_FAILED;
      }
    }
  }
  const answer = reading.ok ? await answerQuery(db, orgId, catalog, within(reading.query, about, opts.about)) : refusal(reading.reason, reading.word);
  return { ok: true, answer, unused: reading.ok ? reading.unused : [], readBy, ...(notice ? { notice } : {}) };
}

/** Example questions that this organization's own data can answer. */
export function examplesFor(catalog: Catalog, about: Source | null = null): string[] {
  if (about) {
    const asked = about.rounds.length > 0;
    return [
      ...(asked ? [about.kind === "change" ? "Which groups are least ready, and why?" : "Which groups score lowest, and why?"] : []),
      ...(about.rounds.length > 1 ? ["What moved since the round before?", "What moved since the first round?"] : []),
      ...(asked ? ["Which areas are furthest below target?", "Which statements are lowest?", "What are people's comments about?"] : []),
      ...(about.kind === "change" ? ["How is adoption going?"] : []),
    ];
  }
  const changes = catalog.sources.filter((s) => s.kind === "change" && s.rounds.length > 0);
  const rerun = catalog.sources.find((s) => s.rounds.length > 1);
  const plain = (title: string) => title.replace(/\s*\(sample\)\s*$/i, "");
  const surveyed = catalog.sources.some((s) => s.rounds.length > 0);
  return [
    ...(changes.length ? ["Which groups are least ready, and why?"] : surveyed ? ["Which groups score lowest, and why?"] : []),
    ...(rerun ? [`What moved in ${plain(rerun.title)} since the first round?`] : []),
    ...(surveyed ? ["Which areas are furthest below target?", "What are people's comments about?"] : []),
    ...(catalog.sources.some((s) => s.kind === "change") ? ["Which groups have several changes at once?", "How is adoption going?"] : []),
  ];
}
