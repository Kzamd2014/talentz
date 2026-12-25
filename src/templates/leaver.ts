import { RECOMMEND_QUESTION } from "@/lib/builder/draft";
import type { BundledTemplate } from "./types";

/**
 * A survey for people who are leaving, written for Talentz.
 * Licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Not adapted from any proprietary survey.
 */
export const leaverSurvey: BundledTemplate = {
  key: "leaver",
  name: "Leaver survey",
  description:
    "Twelve statements for people who are leaving: the work, their manager, growth and pay, and how the organization treated them, a 0 to 10 recommend score, and two open questions. Takes about five minutes.",
  kind: "pulse",
  license: "CC BY 4.0, Talentz contributors",
  content: {
    ongoing: true,
    competencies: [
      {
        name: "The work",
        description: "The job was worthwhile and could be done in reasonable hours.",
        targetLevel: 3.5,
        items: [
          { text: "My work made good use of what I can do." },
          { text: "I could usually get my work done in my normal hours." },
          { text: "I had the information and tools I needed to do my job." },
        ],
        suggestions: [
          "Review the workload of roles people keep leaving before you hire for them again.",
          "Ask the people still in these roles which tasks waste the most time, and remove one.",
        ],
      },
      {
        name: "Manager and team",
        description: "People were supported, heard and treated with respect.",
        targetLevel: 4,
        items: [
          { text: "My manager treated me fairly." },
          { text: "When I raised a problem, something was done about it." },
          { text: "People in my team treated each other with respect." },
        ],
        suggestions: [
          "Give managers a simple way to log concerns their team raises and to report back on what happened.",
          "Offer managers practice in having difficult conversations.",
        ],
      },
      {
        name: "Growth and pay",
        description: "People could move forward and felt fairly paid.",
        targetLevel: 3.5,
        items: [
          { text: "I could see a next step for myself here." },
          { text: "I had the chance to learn things I wanted to learn." },
          { text: "My pay and benefits were fair for the work I did." },
        ],
        suggestions: [
          "Talk with each person once a year about where they want to go next, separately from their performance review.",
          "Check pay for these roles against what similar jobs nearby are paying.",
        ],
      },
      {
        name: "The organization",
        description: "People understood where it was going and would come back.",
        targetLevel: 3.5,
        items: [
          { text: "I understood where the organization was heading." },
          { text: "Decisions that affected me were explained to me." },
          { text: "I would think about working here again." },
        ],
        suggestions: [
          "Explain the reasons for big decisions to the people they affect, at the time.",
          "Keep in touch with people who leave on good terms, and tell them when suitable jobs come up.",
        ],
      },
    ],
    extraQuestions: [{ type: "recommend", text: RECOMMEND_QUESTION }],
    commentQuestions: ["What was the main thing that led you to leave?", "What could we have done differently?"],
  },
};
