/**
 * The two short checks a practitioner fills in for a change: how well its
 * sponsor backs it, and how risky it is. Original wording. Each question
 * carries the action to suggest when the answer shows a gap. Actions say what
 * to do, never what was answered, because people other than the practitioner
 * may read the plan.
 */
import type { ChangePlanStage } from "@/db/schema";

export const CHECK_KINDS = ["sponsor", "risk"] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

/** 0 is what you want, 1 is part of the way, 2 is a gap. */
export type Score = 0 | 1 | 2;
export type Answer = Score | "unsure";
/** By question key. */
export type CheckAnswers = Record<string, Answer>;

export type Question = {
  key: string;
  /** A few words for lists. */
  label: string;
  question: string;
  /** The answers for scores 0, 1 and 2. */
  options: readonly [string, string, string];
  action: { stage: ChangePlanStage; title: string; detail: string };
};
export type Area = { key: string; label: string; questions: readonly Question[] };
export type Check = {
  title: string;
  /** What the check is called inside a sentence. */
  short: string;
  intro: string;
  areas: readonly Area[];
};

const YES = ["Yes", "Partly", "Not yet"] as const;

export const CHECKS: Record<CheckKind, Check> = {
  sponsor: {
    title: "Sponsor check",
    short: "sponsor check",
    intro: "The sponsor is the senior leader who backs this change. Answer for what you have seen them do, not what they have promised.",
    areas: [
      {
        key: "active",
        label: "Taking part",
        questions: [
          {
            key: "present",
            label: "Talks with the people affected",
            question: "Do they talk about the change with the people it affects, not only with other leaders?",
            options: YES,
            action: {
              stage: "prepare",
              title: "Set dates for the sponsor to talk with affected teams",
              detail: "Pick two or three team meetings before go-live. Give the sponsor the reasons for the change, what each team will notice first, and time for questions.",
            },
          },
          {
            key: "decides",
            label: "Makes decisions quickly",
            question: "When the change needs a decision, do they make it within a few days?",
            options: YES,
            action: {
              stage: "prepare",
              title: "Agree with the sponsor how decisions get made",
              detail: "List the decisions coming up, who makes each one and by when. Set a short regular time to settle anything stuck.",
            },
          },
          {
            key: "example",
            label: "Works the new way too",
            question: "Do they work the way the change asks everyone else to?",
            options: YES,
            action: {
              stage: "launch",
              title: "Agree one thing the sponsor will do the new way first",
              detail: "Choose something people will see, such as using the new tool in their own meetings, and start it before teams are asked to.",
            },
          },
        ],
      },
      {
        key: "support",
        label: "Building support",
        questions: [
          {
            key: "leaders",
            label: "Other leaders back it",
            question: "Have the leaders of the affected teams said they back the change?",
            options: YES,
            action: {
              stage: "prepare",
              title: "Bring the leaders of affected teams together",
              detail: "Ask the sponsor to host it. Agree what each leader will do and say, and what they need in return.",
            },
          },
          {
            key: "managers",
            label: "Managers can explain it",
            question: "Have managers heard the reasons from the sponsor, well enough to explain them?",
            options: YES,
            action: {
              stage: "prepare",
              title: "Hold a session for managers with the sponsor",
              detail: "Cover why this change and why now, then let managers practice answering the questions their teams will ask.",
            },
          },
          {
            key: "doubts",
            label: "Follows up on doubts",
            question: "Do they go and talk with leaders who have doubts?",
            options: YES,
            action: {
              stage: "prepare",
              title: "Plan the sponsor's one-to-one talks with leaders",
              detail: "Agree who to meet first and what to listen for. Come back to each person with what will be done about what they raised.",
            },
          },
        ],
      },
      {
        key: "resources",
        label: "Giving resources",
        questions: [
          {
            key: "time",
            label: "Time for the people doing the work",
            question: "Do the people running the change have time set aside for it?",
            options: YES,
            action: {
              stage: "prepare",
              title: "Agree time for the people running the change",
              detail: "Write down how many days a week each person needs and until when. Ask the sponsor to settle it with their managers.",
            },
          },
          {
            key: "budget",
            label: "Budget for training and help",
            question: "Is there money for training, and for help after go-live?",
            options: YES,
            action: {
              stage: "prepare",
              title: "Settle the budget for training and help after go-live",
              detail: "Cost the training, any cover while people learn, and extra help for the first weeks. Ask the sponsor to confirm it in writing.",
            },
          },
          {
            key: "priority",
            label: "Clear about what can wait",
            question: "Have they said which other work can wait while people learn?",
            options: YES,
            action: {
              stage: "launch",
              title: "Ask the sponsor to name the work that can wait",
              detail: "Go through the other work on affected teams' lists. Tell teams what can pause around go-live and when it starts again.",
            },
          },
        ],
      },
    ],
  },
  risk: {
    title: "Risk check",
    short: "risk check",
    intro: "Choose the answer closest to what you know today. It is fine not to be sure: that becomes something to find out.",
    areas: [
      {
        key: "size",
        label: "Size of the change",
        questions: [
          {
            key: "reach",
            label: "How many people it reaches",
            question: "How many people have to work differently?",
            options: ["One team, or a few people", "Several teams", "Most of the organization"],
            action: {
              stage: "prepare",
              title: "Try the change with one group first",
              detail: "Pick a group that is willing and typical. Run the change there, fix what gets in the way, then move on to the next groups.",
            },
          },
          {
            key: "depth",
            label: "How different the work will be",
            question: "How different will their work be?",
            options: ["A little: a short briefing is enough", "Somewhat: they need practice", "Very: a new way of working"],
            action: {
              stage: "prepare",
              title: "Give people time to practice before go-live",
              detail: "Let each group try the new way on real tasks, with someone on hand to help. Keep the old way available until they have.",
            },
          },
          {
            key: "pace",
            label: "Time to get ready",
            question: "Do people have enough time to get ready?",
            options: ["Yes, plenty", "Just enough", "No, it is too fast"],
            action: {
              stage: "prepare",
              title: "Check the go-live date against the work left",
              detail: "List what has to be ready and how long each part takes. If it doesn't fit, move the date or do the change in stages.",
            },
          },
        ],
      },
      {
        key: "history",
        label: "History of change here",
        questions: [
          {
            key: "past",
            label: "How the last big change went",
            question: "How did the last big change here turn out?",
            options: ["It lasted, and people are glad of it", "Mixed results", "It stalled or was dropped"],
            action: {
              stage: "prepare",
              title: "Say what will be different from the last big change",
              detail: "Ask a few people who were there what went wrong and what helped. Share two or three things you are doing differently because of it.",
            },
          },
          {
            key: "trust",
            label: "What people expect from announcements",
            question: "When a change is announced here, what do people expect?",
            options: ["That it will happen, with help", "It depends who announces it", "That it will pass if they wait"],
            action: {
              stage: "launch",
              title: "Make one early promise and keep it in public",
              detail: "Choose something small that matters to the affected teams and can be done within weeks. Tell people when it is done.",
            },
          },
        ],
      },
      {
        key: "overlap",
        label: "Overlap with other changes",
        questions: [
          {
            key: "others",
            label: "Other changes for the same people",
            question: "What else is changing for the same people at the same time?",
            options: ["Nothing big", "One other change", "Two or more other changes"],
            action: {
              stage: "prepare",
              title: "Space this change out from others for the same teams",
              detail: "Meet the people leading the other changes. Agree an order, avoid go-lives in the same month, and join up messages to shared teams.",
            },
          },
          {
            key: "busy",
            label: "How busy people are at go-live",
            question: "Does go-live fall at a busy time for them?",
            options: ["No, a normal time", "Somewhat busy", "Yes, one of their busiest"],
            action: {
              stage: "launch",
              title: "Lighten the load around go-live",
              detail: "Move go-live to a quieter time, or arrange cover and pause other work for the first two weeks.",
            },
          },
        ],
      },
    ],
  },
};

export const UNSURE = "Not sure";
export const questionsIn = (kind: CheckKind): Question[] => CHECKS[kind].areas.flatMap((a) => a.questions);
export const isCheckKind = (value: unknown): value is CheckKind => (CHECK_KINDS as readonly unknown[]).includes(value);
export const answerWords = (q: Question, answer: Answer) => (answer === "unsure" ? UNSURE : q.options[answer]);

/** Reads answers sent by a browser. Every question needs one; `missing` names those without, in order. */
export function readAnswers(kind: CheckKind, input: Record<string, unknown>): { ok: true; answers: CheckAnswers } | { ok: false; missing: string[] } {
  const answers: CheckAnswers = {};
  const missing: string[] = [];
  for (const { key } of questionsIn(kind)) {
    const value = input[key];
    if (value === "unsure") answers[key] = "unsure";
    else if (value === "0" || value === "1" || value === "2") answers[key] = Number(value) as Score;
    else missing.push(key);
  }
  return missing.length ? { ok: false, missing } : { ok: true, answers };
}
