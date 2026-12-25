import { RECOMMEND_QUESTION } from "@/lib/builder/draft";
import type { BundledTemplate } from "./types";

/**
 * A survey for people in their first months, written for Talentz.
 * Licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Not adapted from any proprietary survey.
 */
export const joinerSurvey: BundledTemplate = {
  key: "new-joiner",
  name: "New joiner survey",
  description:
    "Twelve statements for people in their first few months: getting set up, knowing the role, support, and settling in, a 0 to 10 recommend score, and two open questions. Takes about five minutes.",
  kind: "pulse",
  license: "CC BY 4.0, Talentz contributors",
  content: {
    ongoing: true,
    competencies: [
      {
        name: "Getting set up",
        description: "New people have what they need from the start.",
        targetLevel: 4,
        items: [
          { text: "Before my first day, I knew where to be, when, and who to ask for." },
          { text: "The equipment and system access I needed were ready when I started." },
          { text: "My first week had a clear plan." },
        ],
        suggestions: [
          "Keep one checklist for every new starter, with a named person responsible for each item before day one.",
          "Send each new starter a plan for their first week a few days before they begin.",
        ],
      },
      {
        name: "Knowing the role",
        description: "The work matches what was described, and people know what good looks like.",
        targetLevel: 4,
        items: [
          { text: "The job is what I was told it would be when I was hired." },
          { text: "I know what I am expected to have done by the end of my first few months." },
          { text: "I can tell whether I am doing well." },
        ],
        suggestions: [
          "Compare job adverts and interview answers with the real work, and correct what doesn't match.",
          "Write down three things a new starter should have done by 30, 60 and 90 days, and go through them together.",
        ],
      },
      {
        name: "Support",
        description: "New people get time, training and answers.",
        targetLevel: 4,
        items: [
          { text: "My manager makes regular time for me." },
          { text: "The training I have had covers what I actually do." },
          { text: "When I have a question, I know who can answer it." },
        ],
        suggestions: [
          "Have managers meet each new starter every week for the first three months.",
          "Pair each new starter with a colleague outside their reporting line who can answer everyday questions.",
        ],
      },
      {
        name: "Settling in",
        description: "People feel welcome and can see themselves staying.",
        targetLevel: 4,
        items: [
          { text: "The people I work with have made me feel welcome." },
          { text: "I am comfortable saying when I don't understand something." },
          { text: "From what I have seen so far, I can picture myself still working here in a year." },
        ],
        suggestions: [
          "Introduce new starters to the people they will work with most during their first two weeks.",
          "Ask managers to say early on that questions and mistakes are expected while people learn.",
        ],
      },
    ],
    extraQuestions: [{ type: "recommend", text: RECOMMEND_QUESTION }],
    commentQuestions: ["What would have made your first weeks easier?", "What should we keep doing for new people?"],
  },
};
