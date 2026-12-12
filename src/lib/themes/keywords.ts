/**
 * Comment themes without AI: group open comments by keyword. Deterministic,
 * so the same comments always give the same themes, counts and examples.
 *
 * Each theme has a list of word stems. A comment belongs to every theme whose
 * stems match one of its words (a word matches a stem when it starts with
 * it). Comments that match no theme go under "Other comments".
 */

export type ThemeComment = { itemId: string; question: string; text: string };

export type Theme = {
  name: string;
  /** Number of comments in this theme. */
  count: number;
  /** The words that matched, most common first. */
  keywords: string[];
  /** Up to MAX_EXAMPLES comments that show the theme best. */
  examples: ThemeComment[];
};

export const MAX_EXAMPLES = 3;
export const OTHER = "Other comments";

/** Themes common in workplace survey comments. Stems are lowercase. */
export const THEMES: { name: string; stems: string[] }[] = [
  { name: "Workload and time", stems: ["workload", "overwork", "busy", "hours", "overtime", "deadline", "burnout", "burnt", "exhaust", "stretched", "capacity", "understaff", "short-staff", "too much", "pressure", "stress"] },
  { name: "Communication", stems: ["communicat", "inform", "update", "meeting", "listen", "transparen", "feedback", "email", "announce", "news", "heard"] },
  { name: "Managers and leadership", stems: ["manager", "management", "leader", "boss", "supervisor", "director", "executive", "senior"] },
  { name: "Growth and development", stems: ["career", "learn", "train", "develop", "grow", "promot", "skill", "mentor", "coach", "progress"] },
  { name: "Recognition", stems: ["recogni", "apprecia", "thank", "credit", "valued", "praise", "acknowledg"] },
  { name: "Teamwork and collaboration", stems: ["teamwork", "collaborat", "colleague", "coworker", "co-worker", "cooperat", "together", "silo", "other teams", "help each other"] },
  { name: "Tools, systems and resources", stems: ["tool", "system", "software", "equipment", "laptop", "resource", "budget", "process", "admin", "paperwork", "bureaucra"] },
  { name: "Clarity and priorities", stems: ["priorit", "goal", "clarity", "unclear", "clear", "expectation", "direction", "strategy", "objective", "focus", "role"] },
  { name: "Pay and benefits", stems: ["pay", "salary", "salaries", "wage", "benefit", "bonus", "compensat", "pension"] },
  { name: "Flexibility and balance", stems: ["flexib", "remote", "hybrid", "from home", "wfh", "schedule", "balance", "boundar", "family", "weekend", "evening"] },
  { name: "Change and uncertainty", stems: ["change", "restructur", "reorg", "uncertain", "layoff", "redundan", "unstable", "instability"] },
  { name: "Trust and fairness", stems: ["trust", "fair", "favourit", "favorit", "respect", "honest", "inclusi", "belong", "safe"] },
];

const normalize = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9'\- ]+/g, " ").replace(/\s+/g, " ")} `;

/** The stems of one theme that match a comment. */
export function matchingStems(text: string, stems: string[]): string[] {
  const t = normalize(text);
  // Multi-word stems match as phrases; single stems must start a word.
  return stems.filter((s) => t.includes(s.includes(" ") ? ` ${s.trim()}` : ` ${s}`));
}

const byText = (a: ThemeComment, b: ThemeComment) => a.text.localeCompare(b.text) || a.question.localeCompare(b.question);

/**
 * Pick examples: comments that match the most of the theme's keywords, then
 * ones of a readable length, then by text, so the choice never changes. The
 * same wording is never shown twice.
 */
function pickExamples(matches: { comment: ThemeComment; hits: number }[]): ThemeComment[] {
  const readable = (c: ThemeComment) => (c.text.length >= 20 && c.text.length <= 280 ? 0 : 1);
  const seen = new Set<string>();
  const picked: ThemeComment[] = [];
  for (const { comment } of [...matches].sort(
    (a, b) => b.hits - a.hits || readable(a.comment) - readable(b.comment) || byText(a.comment, b.comment),
  )) {
    const key = comment.text.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(comment);
    if (picked.length === MAX_EXAMPLES) break;
  }
  return picked;
}

/** Group comments into keyword themes, biggest first. Empty comments are skipped. */
export function themeComments(comments: ThemeComment[]): Theme[] {
  const list = comments.filter((c) => c.text.trim()).sort(byText);
  const matched = new Set<ThemeComment>();
  const themes: Theme[] = [];

  for (const theme of THEMES) {
    const hits: { comment: ThemeComment; hits: number }[] = [];
    const stemCounts = new Map<string, number>();
    for (const comment of list) {
      const stems = matchingStems(comment.text, theme.stems);
      if (!stems.length) continue;
      hits.push({ comment, hits: stems.length });
      matched.add(comment);
      for (const s of stems) stemCounts.set(s, (stemCounts.get(s) ?? 0) + 1);
    }
    if (!hits.length) continue;
    themes.push({
      name: theme.name,
      count: hits.length,
      keywords: [...stemCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([s]) => s.trim()),
      examples: pickExamples(hits),
    });
  }

  themes.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const other = list.filter((c) => !matched.has(c));
  if (other.length) {
    themes.push({ name: OTHER, count: other.length, keywords: [], examples: pickExamples(other.map((comment) => ({ comment, hits: 0 }))) });
  }
  return themes;
}
