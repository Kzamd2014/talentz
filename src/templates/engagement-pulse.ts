import type { BundledTemplate } from "./types";

/**
 * A short engagement pulse written for Talentz.
 * Licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Not adapted from any proprietary survey.
 */
export const engagementPulse: BundledTemplate = {
  key: "engagement-pulse",
  name: "Engagement pulse",
  description:
    "A 12-statement check on clarity, support, growth, and workload and belonging, plus two open questions. Takes about five minutes.",
  kind: "pulse",
  license: "CC BY 4.0, Talentz contributors",
  content: {
    competencies: [
      {
        name: "Clarity",
        description: "People know what matters and how their work fits in.",
        targetLevel: 4,
        items: [
          { text: "My priorities for the next few weeks are clear to me." },
          { text: "I understand how my work helps the team reach its goals." },
          { text: "When priorities change, I hear about it in time to adjust." },
        ],
        suggestions: [
          "Agree the team's top three priorities for the quarter and share them in writing.",
          "Add a short priorities check to the weekly team meeting.",
        ],
      },
      {
        name: "Support",
        description: "People have what they need and can ask for help.",
        targetLevel: 4,
        items: [
          { text: "I have what I need (tools, information, access) to do my work well." },
          {
            text: "I can raise a concern with my manager without worrying about how it will be received.",
          },
          { text: "People on this team help each other when work piles up." },
        ],
        suggestions: [
          "Ask the team to list the tools or information that slow them down, and fix the top one.",
          "Have managers hold regular one-to-ones with time set aside for concerns.",
        ],
      },
      {
        name: "Growth",
        description: "People are learning and can see a way forward.",
        targetLevel: 3.5,
        items: [
          { text: "I am learning things in my role that will help my career." },
          { text: "I get useful feedback on my work often enough to improve." },
          { text: "I can see a realistic next step for myself here." },
        ],
        suggestions: [
          "Hold a development conversation with each team member this quarter.",
          "Make feedback a regular part of project wrap-ups.",
        ],
      },
      {
        name: "Workload and belonging",
        description: "The pace is sustainable and people feel part of the team.",
        targetLevel: 3.5,
        items: [
          { text: "My workload is manageable most weeks." },
          { text: "I can switch off from work outside my working hours." },
          { text: "I feel I belong on this team." },
        ],
        suggestions: [
          "Review workload across the team and move or drop low-value work.",
          "Agree team norms for messages outside working hours.",
        ],
      },
    ],
    commentQuestions: [
      "What is one thing that would make your work easier?",
      "What should the team keep doing?",
    ],
  },
};
