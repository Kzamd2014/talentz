import type { BundledTemplate } from "./types";

/**
 * A change readiness check written for Talentz. Statements approved by Kelly
 * (Dec 12, 2026). Licensed CC BY 4.0
 * (https://creativecommons.org/licenses/by/4.0/). Not adapted from any
 * proprietary readiness instrument.
 */
export const changeReadiness: BundledTemplate = {
  key: "change-readiness",
  name: "Change readiness",
  description:
    "A 19-statement check on how ready a team is for a change: understanding why, belief in the change, ability and support, leadership backing, and capacity, plus two open questions. Run it before, during and after the change.",
  kind: "pulse",
  license: "CC BY 4.0, Talentz contributors",
  content: {
    competencies: [
      {
        name: "Understanding why",
        description: "People know why the change is happening, what it means for them and when.",
        targetLevel: 4,
        items: [
          { text: "I understand why this change is happening." },
          { text: "I know what will be different for me and my team once the change is in place." },
          { text: "I know when the main parts of this change will happen." },
          { text: "I know where to go with questions about this change." },
        ],
        suggestions: [
          "Write a one-page summary of why the change is happening, what will be different and when, and share it with every team.",
          "Name one contact for questions and publish answers to the most common ones.",
        ],
      },
      {
        name: "Belief in the change",
        description: "People think the change is right and feel heard.",
        targetLevel: 4,
        items: [
          { text: "I think this change is the right thing for our organization." },
          { text: "I believe this change will make our work better in the long run." },
          { text: "People like me had a chance to share our views before decisions were made." },
          { text: "I feel positive about what this change means for me." },
        ],
        suggestions: [
          "Hold listening sessions with the teams most affected and share what changed as a result.",
          "Share early wins and stories from people who already work the new way.",
        ],
      },
      {
        name: "Ability and support",
        description: "People have, or will get, the skills, help and time to work the new way.",
        targetLevel: 4,
        items: [
          { text: "I have, or will get, the skills I need to work the new way." },
          { text: "I know how to get help if I get stuck after the change." },
          { text: "My manager has talked with me about how this change affects my work." },
          { text: "There will be time to learn the new way before it really counts." },
        ],
        suggestions: [
          "Plan training close to go-live, with practice time built into the schedule.",
          "Ask each manager to talk with their team about how the change affects their work.",
          "Set up go-to people or drop-in help for the first weeks after go-live.",
        ],
      },
      {
        name: "Leadership backing",
        description: "Leaders and managers visibly support the change and are honest about it.",
        targetLevel: 4,
        items: [
          { text: "Senior leaders are clearly committed to making this change work." },
          { text: "Leaders explain the reasons for this change in a way I trust." },
          { text: "Leaders are honest about what is hard or still unknown." },
          { text: "My manager supports this change." },
        ],
        suggestions: [
          "Have the sponsor explain the change in person and take questions, including the hard ones.",
          "Brief managers before their teams, so they can answer questions and show support.",
        ],
      },
      {
        name: "Capacity",
        description: "People have room in their workload for the change.",
        targetLevel: 3.5,
        items: [
          { text: "My workload leaves room to take on this change." },
          { text: "This change isn't competing with too many other changes right now." },
          { text: "My team has the people and tools it needs to make this change work." },
        ],
        suggestions: [
          "Pause or drop lower-priority work while the change beds in.",
          "Check the timing against other changes landing on the same teams and stagger them if you can.",
        ],
      },
    ],
    commentQuestions: [
      "What would help you most to make this change work?",
      "What worries you about this change, if anything?",
    ],
  },
};
