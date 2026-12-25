/**
 * What a sponsor or risk check says, in words. Plain, fixed rules over the
 * practitioner's own answers: it is a prompt for a conversation, not a
 * validated measure, and the page says so.
 */
import type { ChangePlanItem } from "@/lib/changes/plan";
import { type Answer, answerWords, CHECKS, type CheckAnswers, type CheckKind, questionsIn, type Score } from "./questions";

/** 0 is good, 2 needs work. "unknown" when too much is "Not sure" to say. */
export type Level = Score | "unknown";

const AREA_WORDS: Record<CheckKind, readonly [string, string, string]> = {
  sponsor: ["In place", "Partly in place", "Missing"],
  risk: ["Low", "Medium", "High"],
};
const OVERALL_WORDS: Record<CheckKind, readonly [string, string, string]> = {
  sponsor: ["Strong sponsor support", "Some gaps in sponsor support", "Weak sponsor support"],
  risk: ["Low risk", "Medium risk", "High risk"],
};
const NOT_KNOWN = "Not known yet";

export type CheckResult = {
  overall: Level;
  /** For example "High risk". */
  words: string;
  areas: { key: string; label: string; level: Level; words: string }[];
  unsure: number;
};

/** An area's level is the average of the answers people were sure of: under 0.5 is good, up to 1.25 is part of the way. */
function areaLevel(answers: Answer[]): Level {
  const known = answers.filter((a) => a !== "unsure");
  if (!known.length) return "unknown";
  const average = known.reduce<number>((sum, a) => sum + a, 0) / known.length;
  return average < 0.5 ? 0 : average <= 1.25 ? 1 : 2;
}

/** Overall is the weakest area, so a strong one can't hide it. Any "Not sure" keeps a check from being called good. */
export function checkResult(kind: CheckKind, answers: CheckAnswers): CheckResult {
  const areas = CHECKS[kind].areas.map((a) => {
    const level = areaLevel(a.questions.map((q) => answers[q.key] ?? "unsure"));
    return { key: a.key, label: a.label, level, words: level === "unknown" ? NOT_KNOWN : AREA_WORDS[kind][level] };
  });
  const unsure = questionsIn(kind).filter((q) => (answers[q.key] ?? "unsure") === "unsure").length;
  const worst = Math.max(0, ...areas.map((a) => (a.level === "unknown" ? 0 : a.level))) as Score;
  const overall: Level = worst === 0 && unsure ? "unknown" : worst;
  return { overall, words: overall === "unknown" ? NOT_KNOWN : OVERALL_WORDS[kind][overall], areas, unsure };
}

/** What the two checks mean together, first index risk, second sponsor. */
const TOGETHER: Record<Score, Record<Score, string>> = {
  0: {
    0: "Nothing here needs urgent work. Check again before go-live.",
    1: "The change itself is low risk. Close the sponsor gaps while there is time.",
    2: "The change itself is low risk, but it can still stall with nobody behind it. Agree with the sponsor what you need from them.",
  },
  1: {
    0: "The backing is there. Ask the sponsor to help with the risks below.",
    1: "Work on both. Start with the sponsor gaps, because the sponsor can help with the risks.",
    2: "Start with the sponsor. The risks are easier to deal with once they are behind it.",
  },
  2: {
    0: "This is a risky change with good backing. Ask the sponsor to take on the biggest risk below.",
    1: "This is a risky change and it leans on its sponsor. Close the sponsor gaps before you announce more.",
    2: "This is a risky change without the backing it needs. Settle the sponsor gaps before you announce more or confirm the go-live date.",
  },
};

export function togetherWords(sponsor: CheckResult | null, risk: CheckResult | null): string | null {
  if (!sponsor || !risk || sponsor.overall === "unknown" || risk.overall === "unknown") return null;
  return TOGETHER[risk.overall][sponsor.overall];
}

export type Gap = {
  /** The id the action has in the change plan, so it is never added twice. */
  id: string;
  kind: CheckKind;
  label: string;
  /** What was answered, in the words of the question. */
  answer: string;
  /** 2 is a clear gap, 1 is part of the way, 0 is something to find out. */
  weight: Score;
  action: ChangePlanItem;
};

/** Every answer worth acting on, clearest gaps first. */
export function checkGaps(checks: Partial<Record<CheckKind, CheckAnswers>>): Gap[] {
  const gaps = (["sponsor", "risk"] as const).flatMap((kind) => {
    const answers = checks[kind];
    if (!answers) return [];
    return questionsIn(kind).flatMap((q): Gap[] => {
      const answer = answers[q.key] ?? "unsure";
      if (answer === 0) return [];
      const base = { kind, label: q.label, answer: answerWords(q, answer) };
      // An action about the sponsor is about one real person, so it is kept as
      // private as one about someone on the stakeholder map.
      const about = kind === "sponsor" ? { stakeholder: true } : {};
      if (answer === "unsure") {
        const id = `check-${kind}-${q.key}-ask`;
        return [{ ...base, id, weight: 0, action: { id, stage: "prepare", title: `Find out: ${q.label.toLowerCase()}`, detail: "Ask two or three people who would know, and agree what it means for the plan.", ...about } }];
      }
      const id = `check-${kind}-${q.key}`;
      return [{ ...base, id, weight: answer, action: { id, ...q.action, ...about } }];
    });
  });
  return gaps.sort((a, b) => b.weight - a.weight);
}
