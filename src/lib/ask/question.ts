/**
 * Reads a plain-language question with fixed rules: what it asks about, which
 * survey or change, which groups and which areas. Pure, with no database, no
 * scores and no AI. It only chooses what to look up; the figures come later,
 * from the results readers (src/lib/data/ask.ts).
 */
import { isNameWord, nameAt, nameWords, plainText } from "@/lib/ai/names";

export const QUESTION_LIMIT = 300;

export const TOPICS = ["overview", "groups", "areas", "statements", "movement", "compare", "adoption", "load", "themes", "responses"] as const;
export type Topic = (typeof TOPICS)[number];
/** Why a question isn't answered. */
export const REFUSALS = ["person", "who-said", "talent", "benchmark", "unknown-name", "unclear"] as const;
export type Refusal = (typeof REFUSALS)[number];

/** A change project, or a survey with its reruns. */
export type Source = {
  key: string;
  kind: "change" | "survey";
  id: string;
  title: string;
  /** Rounds that have been opened, oldest first. */
  rounds: { id: string; name: string; label: string | null }[];
  /** Section names in its surveys. */
  areas: string[];
};

/** Everything a question can name. Names only, never figures. Sources are newest first. */
export type Catalog = { sources: Source[]; groups: string[] };

export type Query = {
  topic: Topic;
  /** Lowest first, or highest first. */
  order: "low" | "high";
  /** Source keys the question names. Empty when it names none. */
  sources: string[];
  /** One round the question names, if any. */
  round: string | null;
  areas: string[];
  groups: string[];
  /** Compare with the first round instead of the one before. */
  sinceStart: boolean;
  /** Areas by their gap to target rather than their score. */
  byGap: boolean;
  /** Only change projects, when no source is named. */
  changesOnly: boolean;
};

export type Reading =
  | { ok: true; query: Query; /** Words the rules made nothing of. */ unused: string[] }
  | { ok: false; reason: Refusal; word?: string; unused?: string[] };

const PLAIN_WORDS = new Set(
  `a about above across action actions after again against all already also am among an and any anyone anything are area areas around as ask at average averages
  be because been before behind being below best better between biggest both but by can change changed changes changing close closest come coming compare compared comparison
  could current currently did differ difference different do does doing done down during each either else enough ever every everyone far feel feeling feels few figure figures
  find first focus for from furthest get getting give go goes going good got group groups had has have having help here high higher highest how i if in into is isn't it its
  just key kind know last late latest least less let level like list little look looking lot low lower lowest main make many matter me mean might month months more most much my
  near need needs new next no not now number numbers of off on once one ones only or org organization other our out over overall part people per place please point points put
  question questions rate rated rating readiness ready really recent recently result results right round rounds same say saying says score scored scores scoring see seem
  seems several she should show showing shown since so some something staff start started still summarise summarize summary survey surveys tell than that the their them
  then there these they thing things think this those through time times to today together too top toward towards two under until up us use used using very was way we well
  were what what's whats when where which while who whole whose why will with within work workforce working worried worry worst would year yet you your
  rank explain describe identify highlight provide display check talentz project projects assessment assessments team teams department departments employees pulse sample data`.split(/\s+/),
);

/** Lowercase words, keeping apostrophes inside them, with a possessive 's taken off. */
const wordsOf = (text: string) =>
  (text.normalize("NFC").replace(/[’‘`]/g, "'").match(/[\p{L}\p{M}\p{N}]+(?:'[\p{L}\p{M}]+)*/gu) ?? []).map((w) => w.replace(/'s$/i, ""));
const flat = (text: string) => ` ${wordsOf(text).map((w) => w.toLowerCase()).join(" ")} `;

/** A rough stem, so "leaders" meets "leadership" halfway and "surveys" meets "survey". */
const stem = (w: string) => (w.length <= 4 ? w : w.replace(/(ships?|ments?|ings?|ers?|ies|es|s|y|ed)$/, ""));
/** Words too common in titles to tell one from another. */
const GENERIC = new Set(["sample", "the", "a", "an", "of", "and", "in", "to", "for", "new", "our", "survey", "pulse", "check", "team", "teams", "readiness", "change", "project", "assessment", "round", "system"]);
const telling = (name: string) => [...new Set(wordsOf(name).map((w) => w.toLowerCase()).filter((w) => !GENERIC.has(w) && w.length > 1))];

/** How much of a name the question uses, 0 to 1. */
type Asked = { text: string; stems: Set<string> };
function share(name: string, asked: Asked, words = telling(name)): number {
  const plain = flat(name.replace(/\(.*?\)/g, ""));
  if (plain.trim() && asked.text.includes(plain)) return 1;
  if (!words.length) return 0;
  return words.filter((w) => asked.stems.has(stem(w))).length / words.length;
}

function bestMatches<T>(items: T[], score: (item: T) => number, least = 0.5): T[] {
  const scored = items.map((item) => ({ item, n: score(item) }));
  const top = Math.max(0, ...scored.map((s) => s.n));
  return top >= least ? scored.filter((s) => s.n === top).map((s) => s.item) : [];
}

const RULES: [Topic, RegExp][] = [
  ["load", /change (load|fatigue)|overlap|(several|multiple|many|most) changes|changes at once|at the same time|go live|goes live|going live/],
  ["adoption", /adopt|uptake|usage|\busing\b|take up|rolled out|rollout/],
  ["responses", /response rate|\bresponses?\b|\bresponded\b|\banswered\b|how many (people|staff|employees)/],
  ["statements", /statement|which question|what question|\bquestions\b.*(low|high|worst|best|scor)|(lowest|highest|worst|best) (scoring )?question/],
  [
    "movement",
    /(what|how|has|have|had|which)\b.*\b(changed|moved|shifted)\b|\bmov(e|ed|ing|ement)\b|improv|better|worse|progress|trend|over time|\bsince\b|between rounds|(last|previous|first|earlier) (round|time)|gone (up|down)|going (up|down)|\bdrop|declin|\bincreas|\bdecreas|\brose\b|\bfell\b|\brisen\b|\bfallen\b/,
  ],
  ["themes", /comment|\bsaying\b|\bsay\b|\bsaid\b|written|mention|talking about/],
  ["compare", /\b(which|what) (change|project|change project|survey|assessment)s?\b|(compare|across|between|rank) (our |the |my |all )*(change|project|survey|assessment)s?/],
  ["groups", /\b(groups|teams|departments|sites|locations)\b|\b(which|what|each|every|any|by|per) (group|team|department|site|location)\b|\bwho\b/],
  ["areas", /\bareas?\b|\bthemes?\b|section|competenc|\bgaps?\b|\btargets?\b|weak|strength|strong|focus|priorit|worr|concern|risk|problem|lowest|highest|holding .*back|struggl/],
  ["overview", /\bhow\b|overall|summar|read(y|iness)|status|\bscor|results?|doing|look(s|ing)? like/],
];

export const defaultQuery = (topic: Topic): Query => ({
  topic,
  order: "low",
  sources: [],
  round: null,
  areas: [],
  groups: [],
  sinceStart: false,
  byGap: false,
  changesOnly: false,
});

/**
 * `people` are names Talentz knows, only to notice a question about one
 * person. Pass none in pseudonymous mode, where an answer must not show
 * whether a typed name is on the list.
 * `about` is the survey or change the page is about, for a question that names none.
 */
export function readQuestion(typed: string, catalog: Catalog, people: string[] = [], about: Source | null = null): Reading {
  const raw = plainText(typed);
  const text = flat(raw);
  const words = wordsOf(raw);
  const asked = { text, stems: new Set(words.map((w) => stem(w.toLowerCase()))) };

  if (/\bwho\b.*\b(said|say|says|wrote|write|answered|responded|replied|commented|rated|gave|left|filled|hasn't|haven't|didn't|did not|has not|have not)\b|whose (comment|answer|response)/.test(text))
    return { ok: false, reason: "who-said" };
  if (/\b(which|what|any|one|a single|each|every|specific|individual) (person|individual|employee|colleague|respondent|manager|leader)\b|\bindividuals\b|\bwhich (people|employees|staff|managers|leaders)\b|\bname names\b/.test(text))
    return { ok: false, reason: "person" };

  // Names first, so "New team structure" isn't read as a question about teams.
  const sources = bestMatches(catalog.sources, (s) => Math.max(...[s.title, ...s.rounds.map((r) => r.name)].map((name) => share(name, asked))));
  const groups = catalog.groups.filter((g) => flat(g).trim() && text.includes(flat(g)));
  const groupWords = new Set(groups.flatMap((g) => wordsOf(g).map((w) => w.toLowerCase())));
  // Only areas its surveys have. "Why" alone is a question, not "Understanding why".
  const areaNames = [...new Set((sources.length ? sources : about ? [about] : catalog.sources).flatMap((s) => s.areas))];
  const areas = bestMatches(areaNames, (a) => share(a, asked, telling(a).filter((w) => w !== "why"))).filter((a) => !telling(a).every((w) => groupWords.has(w)));
  const labelled = (sources.length ? sources : about ? [about] : catalog.sources).flatMap((s) => s.rounds).filter((r) => r.label && flat(r.label).trim().length > 3 && text.includes(flat(r.label)));

  let rest = text;
  for (const s of sources) {
    for (const name of [s.title, ...s.rounds.map((r) => r.name)]) rest = rest.replace(flat(name.replace(/\(.*?\)/g, "")), " ");
  }

  if (/\b(360|360s|nine box|9 box|succession|successors?|talent reviews?|high potentials?|promot\w*|performance reviews?|development plans?)\b/.test(rest) && !sources.length)
    return { ok: false, reason: "talent" };
  if (/benchmark|industry|other (companies|organizations|organisations|firms)|competitors?|national average/.test(rest)) return { ok: false, reason: "benchmark" };

  // Every word in the names Talentz knows, whole or in part.
  const named = [...catalog.sources.flatMap((s) => [s.title, ...s.rounds.flatMap((r) => [r.name, r.label ?? ""]), ...s.areas]), ...catalog.groups];
  const known = new Set(named.flatMap((n) => wordsOf(n).map((w) => stem(w.toLowerCase()))));
  const isRuleWord = (w: string) => RULES.some(([, rule]) => rule.test(` ${w} `));
  const isPlain = (w: string) => PLAIN_WORDS.has(w) || known.has(stem(w)) || isRuleWord(w) || /^\d+$/.test(w);
  const personWords = nameWords(people);

  const starts = new Set((raw.match(/(?:^|[.!?]\s+)["“(]*[\p{L}\p{M}'’]+/gu) ?? []).map((m) => wordsOf(m).at(-1)));
  const unused: string[] = [];
  // A name typed in pieces, such as "mc tavish".
  for (let i = 0; i < words.length; i++) {
    const pieces = words.slice(i, i + nameAt(words, i, personWords));
    if (pieces.some((p) => !isPlain(p.toLowerCase()))) return { ok: false, reason: "unknown-name", word: pieces.join(" ") };
  }
  for (const word of words) {
    const w = word.toLowerCase();
    const listed = isNameWord(word, personWords);
    const looksLikeName = /^\p{Lu}[\p{Ll}\p{M}'-]/u.test(word) && !starts.has(word);
    // "How is Rose doing?" is about Rose, though "rose" is also a plain word.
    if (isPlain(w) && !(listed && looksLikeName && !known.has(stem(w)))) continue;
    if (looksLikeName || listed) return { ok: false, reason: "unknown-name", word };
    if ((w.length >= 3 || /^\p{Lu}./u.test(word)) && !unused.includes(w)) unused.push(w);
  }

  const topic = RULES.find(([, rule]) => rule.test(rest))?.[0] ?? (areas.length || groups.length || sources.length ? "overview" : null);
  if (!topic) return { ok: false, reason: "unclear", unused };
  const query = defaultQuery(topic);
  // "Which themes are lowest?" is about scores, "what themes come up?" about comments.
  const ranked = /low|high|worst|best|weak|strong|gap|target|behind|ahead/.test(rest);
  if (topic === "areas" && /\bthemes?\b/.test(rest) && !ranked) query.topic = "themes";
  // One area for everyone and each group, or one group's areas.
  if (areas.length && ["areas", "overview"].includes(topic)) query.topic = "groups";
  query.order = /\b(most ready|readiest|highest|best|strongest|strengths?|strong|top|ahead|doing well|most positive|happiest)\b/.test(rest) ? "high" : "low";
  query.sources = sources.map((s) => s.key);
  query.round = labelled.length === 1 ? labelled[0].id : null;
  query.areas = areas;
  query.groups = groups;
  query.sinceStart = /\b(since|from) (the )?(start|beginning|baseline|first)|first round|overall change/.test(rest);
  query.byGap = query.topic === "areas" && /\bgaps?\b|\btargets?\b/.test(rest) && query.order === "low";
  query.changesOnly = !sources.length && /\bread(y|iness|iest)\b|\bchange projects?\b|\b(which|our|the) changes?\b/.test(rest);
  return { ok: true, query, unused };
}
