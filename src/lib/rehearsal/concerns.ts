/**
 * The five things a change announcement has to answer, used by the change
 * rehearsal. Survey areas are matched to these fixed concerns here, on the
 * server, so the AI only ever hears about the concerns and never about a
 * group. Safe to import in browser code.
 */
export const CONCERNS = ["why", "belief", "support", "leadership", "capacity"] as const;
export type Concern = (typeof CONCERNS)[number];

export const CONCERN_WORDS: Record<Concern, string> = {
  why: "Understanding why",
  belief: "Belief in the change",
  support: "Ability and support",
  leadership: "Leadership backing",
  capacity: "Capacity",
};

/** The areas of the two bundled readiness templates. Any other area is left out rather than guessed at. */
const AREAS: Record<string, Concern> = {
  "understanding why": "why",
  "belief in the change": "belief",
  "ability and support": "support",
  "leadership backing": "leadership",
  capacity: "capacity",
  "fit of the change": "why",
  "commitment to the change": "belief",
  "welcoming the change": "belief",
  "confidence in making the change": "support",
};

export const concernFor = (area: string): Concern | null => AREAS[area.trim().toLowerCase()] ?? null;

export const isConcern = (v: unknown): v is Concern => (CONCERNS as readonly unknown[]).includes(v);

export const DRAFT_LIMITS = { min: 40, max: 6000 } as const;

/** What a rehearsal says about one concern. */
export type ConcernGuess = { reaction: string; questions: string[] };

/** A line of the draft, word for word, that could lose people. */
export type RiskyLine = { quote: string; why: string; concerns: Concern[]; suggestion: string };

/** What the AI or the built-in rules return. Nothing in it mentions a group. */
export type Guesses = { concerns: Record<Concern, ConcernGuess>; lines: RiskyLine[]; rewrite: string };

/** Groups that share the same weakest areas, with the figures shown on the readiness view. */
export type Audience = {
  title: string;
  /** Weakest first, one or two. */
  concerns: Concern[];
  /** "Sales: Capacity 2.71", already past the anonymity floor. */
  basis: string[];
};

export type Rehearsal = Guesses & {
  source: "ai" | "built-in";
  /** Why the built-in rules were used instead of the AI, if it failed. */
  notice?: string;
  audiences: Audience[];
  /** The readiness round used, or null when none has 5 or more responses. */
  round: string | null;
  /** Whether some groups had too few answers to use. */
  hiddenGroups: boolean;
  /** Set when exactly one person on the map has high influence and low support: nobody's reaction is guessed one to one. */
  oneToOne: boolean;
};

export type DraftCheck = { ok: true; draft: string } | { ok: false; error: string };

export function checkDraft(input: unknown): DraftCheck {
  const draft = typeof input === "string" ? input.normalize("NFC").replace(/\r\n?/g, "\n").trim() : "";
  if (!draft) return { ok: false, error: "Paste your draft announcement first." };
  if (draft.length < DRAFT_LIMITS.min) return { ok: false, error: "That's too short to rehearse. Paste at least a couple of sentences." };
  if (draft.length > DRAFT_LIMITS.max) return { ok: false, error: `Keep the draft under ${DRAFT_LIMITS.max.toLocaleString("en")} characters.` };
  return { ok: true, draft };
}

/** Made up, and deliberately not very good, so there is something to find. */
export const SAMPLE_DRAFT = `Hi all,

We are excited to announce that it has been decided to move all shift scheduling to a new system, effective immediately. This will streamline our processes and drive efficiencies across the business.

The transition will be seamless and should have minimal impact on your day-to-day work. All staff are required to complete the online module before their next shift.

More details will follow in due course.

Thank you for your cooperation.`;
