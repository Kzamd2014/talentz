/**
 * The four surveys of a training program: what each is called, when it is
 * due, what it asks and what to do next. Pure; no database.
 */
import type { TemplateContent } from "@/db/schema";
import { cleanDate } from "@/lib/changes/validate";
import { addDays } from "@/lib/dev-plans/check-ins";
import { AFTER_QUESTIONS, LATER_QUESTIONS, PROGRAM_ITSELF, trainingProgramSurvey, USING_IT } from "@/templates/training";

export const STAGES = ["before", "after", "later", "managers"] as const;
export type Stage = (typeof STAGES)[number];
/** The surveys the people who took part answer, in order. Only these are compared. */
export const PEOPLE_STAGES = ["before", "after", "later"] as const;
export type PeopleStage = (typeof PEOPLE_STAGES)[number];

export function isStage(value: unknown): value is Stage {
  return typeof value === "string" && (STAGES as readonly string[]).includes(value);
}

export const STAGE_LABEL: Record<Stage, string> = {
  before: "Before",
  after: "Right after",
  later: "Later",
  managers: "Managers",
};

export const TRAINING_LIMITS = { name: 100, goal: 500, minDays: 7, maxDays: 365 } as const;
export const DEFAULT_FOLLOW_UP = 60;

export type TrainingInput = { name: string; goal: string | null; startsOn: string; endsOn: string; followUpDays: number };
export type TrainingField = "name" | "goal" | "startsOn" | "endsOn" | "followUpDays";
export type TrainingFieldErrors = Partial<Record<TrainingField, string>>;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Check a program's details, as typed. Never trusts the shape of the input. */
export function validateTraining(
  input: Record<TrainingField, unknown>,
): { ok: true; training: TrainingInput } | { ok: false; fieldErrors: TrainingFieldErrors } {
  const fieldErrors: TrainingFieldErrors = {};
  const name = text(input.name).replace(/\s+/g, " ");
  if (!name) fieldErrors.name = "Give the program a name.";
  else if (name.length > TRAINING_LIMITS.name) fieldErrors.name = `Keep the name to ${TRAINING_LIMITS.name} characters.`;
  const goal = text(input.goal);
  if (goal.length > TRAINING_LIMITS.goal) fieldErrors.goal = `Keep this to ${TRAINING_LIMITS.goal} characters.`;
  const startsOn = cleanDate(input.startsOn);
  if (!startsOn) fieldErrors.startsOn = "Enter the date the program starts.";
  const endsOn = cleanDate(input.endsOn);
  if (!endsOn) fieldErrors.endsOn = "Enter the date the program ends. For a one-day program, use the same date.";
  else if (startsOn && endsOn < startsOn) fieldErrors.endsOn = "The end date can't be before the start date.";
  const days = text(input.followUpDays);
  const followUpDays = /^\d{1,3}$/.test(days) ? Number(days) : NaN;
  if (!(followUpDays >= TRAINING_LIMITS.minDays && followUpDays <= TRAINING_LIMITS.maxDays)) {
    fieldErrors.followUpDays = `Enter a number of days from ${TRAINING_LIMITS.minDays} to ${TRAINING_LIMITS.maxDays}.`;
  }
  if (Object.keys(fieldErrors).length) return { ok: false, fieldErrors };
  return { ok: true, training: { name, goal: goal || null, startsOn: startsOn!, endsOn: endsOn!, followUpDays } };
}

type Dates = { startsOn: string; endsOn: string; followUpDays: number };

/** The day each survey should go out. */
export function dueOn(stage: Stage, p: Dates): string {
  if (stage === "before") return p.startsOn;
  if (stage === "after") return p.endsOn;
  return addDays(p.endsOn, p.followUpDays);
}

/** The survey's name: what people see in their email and at the top of the survey. */
export function surveyName(stage: Stage, programName: string): string {
  const when: Record<Stage, string> = {
    before: "before the program",
    after: "right after the program",
    later: "some time after the program",
    managers: "for managers",
  };
  return `${programName}: ${when[stage]}`;
}

/**
 * What a survey for the people who took part asks. `asked` is the earlier
 * survey's questions as the practitioner left them, so the statements match
 * word for word and can be compared; without one, the bundled set is used.
 */
export function contentFor(stage: PeopleStage, asked: TemplateContent | null): TemplateContent {
  const bundled = trainingProgramSurvey.content;
  const base = (asked ?? bundled).competencies.filter((c) => c.name !== PROGRAM_ITSELF.name);
  // Recommend and choice questions carry over too, so their figures can be compared.
  const extras = asked?.extraQuestions?.length ? { extraQuestions: asked.extraQuestions } : {};
  if (stage === "before") return { ...extras, competencies: base, commentQuestions: bundled.commentQuestions };
  if (stage === "after") {
    return { ...extras, competencies: [...base.filter((c) => c.name !== USING_IT), PROGRAM_ITSELF], commentQuestions: AFTER_QUESTIONS };
  }
  // Copied from the survey right after, which leaves this section out.
  const usingIt = bundled.competencies.find((c) => c.name === USING_IT)!;
  const copiedFromAfter = asked?.competencies.some((c) => c.name === PROGRAM_ITSELF.name) && !base.some((c) => c.name === USING_IT);
  return { ...extras, competencies: copiedFromAfter ? [...base, usingIt] : base, commentQuestions: LATER_QUESTIONS };
}

export type StageSurvey = { status: "draft" | "open" | "closed" } | null;

/**
 * Whether a survey can be set up now, and if not, why. The later surveys copy
 * the questions of an earlier one, which must be fixed (opened) first.
 */
export function setUpBlock(stage: Stage, surveys: Record<Stage, StageSurvey>): string | null {
  if (surveys[stage]) return "This survey is already set up.";
  if (stage === "managers") return null;
  if (stage === "before") {
    return surveys.after || surveys.later ? "A later survey is already set up, so it is too late for one before the program." : null;
  }
  const source = surveys.before ?? (stage === "later" ? surveys.after : null);
  if (stage === "after" && surveys.later) return "The later survey is already set up.";
  if (source?.status === "draft") {
    return `Open the ${surveys.before ? "“before”" : "“right after”"} survey first. Its questions are then fixed, so this one can ask the same ones.`;
  }
  return null;
}
