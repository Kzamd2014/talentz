import type { TemplateContent } from "@/db/schema";
import type { BundledTemplate } from "./types";

/**
 * Two sets written for Talentz to check whether a training program made a
 * difference: one for the people who take part, one for their managers.
 * Licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Not adapted from any proprietary survey or evaluation model.
 */
const LICENSE = "CC BY 4.0, Talentz contributors";

/** Left out of the survey right after the program: nobody has been back at work yet. */
export const USING_IT = "Using it at work";

export const trainingProgramSurvey: BundledTemplate = {
  key: "training-program",
  name: "Training program check",
  description:
    "12 statements on knowing how, confidence, using it at work and support, plus two open questions. Made to be asked before a program and again after it. Start it from the Training page to get the before, after and later versions.",
  kind: "pulse",
  license: LICENSE,
  content: {
    competencies: [
      {
        name: "Knowing how",
        description: "People know what good looks like and how to do it.",
        targetLevel: 4,
        items: [
          { text: "I know what good work looks like in the skills this program covers." },
          { text: "I could explain the main ideas behind these skills to a colleague." },
          { text: "I know which steps to take when I need these skills." },
        ],
        suggestions: [
          "Give people a one-page guide with the main steps to keep at their desk.",
          "Run a short refresher on the part people were least sure about.",
        ],
      },
      {
        name: "Confidence",
        description: "People feel able to use the skills, including when it gets difficult.",
        targetLevel: 4,
        items: [
          { text: "I feel confident using these skills in my daily work." },
          { text: "I can handle most problems that come up when I use these skills." },
          { text: "I would be comfortable showing someone else how to use these skills." },
        ],
        suggestions: [
          "Set up practice in pairs, using real examples from people's own work.",
          "Name someone people can go to when they get stuck.",
        ],
      },
      {
        name: USING_IT,
        description: "The skills show up in everyday work.",
        targetLevel: 3.5,
        items: [
          { text: "I use these skills most weeks." },
          { text: "I notice chances to use these skills in my work." },
          { text: "When work gets busy, I still use these skills." },
        ],
        suggestions: [
          "Ask each person to pick one task this month where they will use what they learned.",
          "Build the new way of working into the checklists and templates people already use.",
        ],
      },
      {
        name: "Support to use it",
        description: "People have the time, tools and encouragement they need.",
        targetLevel: 4,
        items: [
          { text: "I have time to practice these skills." },
          { text: "My manager encourages me to use these skills." },
          { text: "I have the tools and information I need to use these skills." },
        ],
        suggestions: [
          "Ask managers to talk with each person about what they learned in their next one-to-one.",
          "Set aside an hour a week for practice in the first month.",
        ],
      },
    ],
    commentQuestions: [
      "What would you most like to do better after this program?",
      "What could make it hard to use what you learn?",
    ],
  },
};

/** Asked only right after the program. Shown on its own, never compared. */
export const PROGRAM_ITSELF: TemplateContent["competencies"][number] = {
  name: "The program itself",
  description: "What people thought of the training.",
  targetLevel: 4,
  items: [
    { text: "What we covered is relevant to my work." },
    { text: "The examples and practice helped me learn." },
    { text: "The pace was about right for me." },
    { text: "The program was a good use of my time." },
  ],
  suggestions: ["Ask a few people which part to cut and which part needs more time before the program runs again."],
};

export const AFTER_QUESTIONS = ["What is the first thing you will try at work?", "What should we change before we run this program again?"];
export const LATER_QUESTIONS = ["What have you done differently since the program?", "What has made it hard to use what you learned?"];

export const trainingManagersSurvey: BundledTemplate = {
  key: "training-managers",
  name: "Training follow-up for managers",
  description:
    "6 statements asking managers what they have seen since their people took part in a program, plus one open question. It asks about teams, not named people: leave out managers with only one person on the program.",
  kind: "pulse",
  license: LICENSE,
  content: {
    competencies: [
      {
        name: "What managers see",
        description: "Whether the skills show up in the team's work.",
        targetLevel: 3.5,
        items: [
          { text: "I see the skills from the program being used in my team's work." },
          { text: "The quality of the work these skills affect has improved." },
          { text: "The skills are still in use now that some weeks have passed." },
        ],
        suggestions: ["Ask managers for one example of the skills in use, and share it with the next group."],
      },
      {
        name: "Backing from managers",
        description: "Whether managers can help people use what they learned.",
        targetLevel: 4,
        items: [
          { text: "I know what the program covered." },
          { text: "I have talked with my team about how to use what was learned." },
          { text: "I can give people time to practice the new skills." },
        ],
        suggestions: ["Send managers a short summary of the program with two questions to ask their team."],
      },
    ],
    commentQuestions: ["What would help your team use these skills more? Please don't name or describe anyone."],
  },
};
