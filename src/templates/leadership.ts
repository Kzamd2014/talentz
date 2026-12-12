import type { BundledTemplate } from "./types";

/**
 * A leadership competency set written for Talentz. The team rates leadership
 * in their part of the organization as a whole, not a named person.
 * Licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Original wording; not adapted from any proprietary competency model.
 */
export const leadershipCompetencies: BundledTemplate = {
  key: "leadership-competencies",
  name: "Leadership competencies",
  description:
    "24 statements across six leadership competencies (direction, trust, communication, developing people, results and change), plus two open questions. Takes about eight minutes.",
  kind: "competency",
  license: "CC BY 4.0, Talentz contributors",
  content: {
    competencies: [
      {
        name: "Setting direction",
        description: "Leaders make the way forward clear and decide in time.",
        targetLevel: 4,
        items: [
          { text: "Leaders here explain where we are heading and why." },
          { text: "Leaders here connect our team's goals to the organization's priorities." },
          { text: "Leaders here make decisions in time for us to act on them." },
          { text: "Leaders here are clear about what we will stop doing or not do." },
        ],
        suggestions: [
          "Share a one-page summary of direction and priorities, and revisit it each quarter.",
          "Agree decision deadlines for open questions that are holding the team up.",
        ],
      },
      {
        name: "Building trust",
        description: "Leaders are reliable, honest and fair.",
        targetLevel: 4,
        items: [
          { text: "Leaders here do what they say they will do." },
          { text: "Leaders here admit mistakes and what they learned from them." },
          { text: "Leaders here are open about the reasons behind decisions that affect us." },
          { text: "Leaders here treat people fairly and consistently." },
        ],
        suggestions: [
          "Track leadership commitments made to the team and report back on them.",
          "Explain the reasoning behind the next big decision, including options that were rejected.",
        ],
      },
      {
        name: "Communicating and listening",
        description: "Leaders keep people informed and want to hear other views.",
        targetLevel: 4,
        items: [
          { text: "Leaders here keep us informed about changes that affect our work." },
          { text: "Leaders here listen to concerns before responding." },
          { text: "Leaders here ask for different views before deciding." },
          { text: "I can disagree with leaders here without negative consequences." },
        ],
        suggestions: [
          "Set a regular, predictable update on changes that affect the team.",
          "Hold listening sessions where leaders ask questions and mostly listen.",
        ],
      },
      {
        name: "Developing people",
        description: "Leaders help people grow and recognize good work.",
        targetLevel: 3.5,
        items: [
          { text: "Leaders here give feedback that helps people improve." },
          { text: "Leaders here take a real interest in people's growth." },
          { text: "Leaders here give people stretch work and the support to succeed at it." },
          { text: "Leaders here notice and recognize good work." },
        ],
        suggestions: [
          "Hold a development conversation with each person this quarter.",
          "Build quick recognition of good work into team meetings.",
        ],
      },
      {
        name: "Delivering results",
        description: "Leaders set clear expectations and clear the way.",
        targetLevel: 4,
        items: [
          { text: "Leaders here set clear expectations for our work." },
          { text: "Leaders here remove obstacles that slow the team down." },
          { text: "Leaders here hold people accountable in a fair way." },
          { text: "Leaders here follow through on commitments to other teams." },
        ],
        suggestions: [
          "Ask the team for its top three obstacles and assign a leader to each.",
          "Agree what good looks like for the team's main pieces of work.",
        ],
      },
      {
        name: "Leading change",
        description: "Leaders bring people with them through change.",
        targetLevel: 3.5,
        items: [
          { text: "Leaders here explain the reasons for a change before asking us to make it." },
          { text: "Leaders here involve the people affected in shaping a change." },
          { text: "Leaders here support people through the hard parts of a change." },
          { text: "Leaders here check whether a change is working and adjust it." },
        ],
        suggestions: [
          "Involve a few of the people affected in planning the next change.",
          "Schedule a check-in a month after each change to see what needs adjusting.",
        ],
      },
    ],
    commentQuestions: [
      "What is one thing our leaders should start doing?",
      "What should our leaders keep doing?",
    ],
  },
};
