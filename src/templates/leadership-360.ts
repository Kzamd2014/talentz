import type { BundledTemplate } from "./types";
import { leadershipCompetencies } from "./leadership";

/**
 * The leadership competency set rewritten for 360 feedback on one person
 * (Release 4). Raters see the person's first name in place of {name}.
 * Licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
 * Original wording; not adapted from any proprietary 360 instrument.
 */
const statements: Record<string, string[]> = {
  "Setting direction": [
    "{name} explains where the team is heading and why.",
    "{name} links the team's work to the organization's priorities.",
    "{name} makes decisions in time for others to act on them.",
    "{name} is clear about what the team will stop doing or not take on.",
  ],
  "Building trust": [
    "{name} does what they say they will do.",
    "{name} owns up to mistakes and shares what they learned.",
    "{name} is open about the reasons behind decisions that affect others.",
    "{name} treats people fairly and consistently.",
  ],
  "Communicating and listening": [
    "{name} keeps people informed about changes that affect their work.",
    "{name} listens to concerns before responding.",
    "{name} asks for different views before deciding.",
    "People can disagree with {name} without worrying about the consequences.",
  ],
  "Developing people": [
    "{name} gives feedback that helps people improve.",
    "{name} takes a real interest in other people's growth.",
    "{name} gives people stretching work and the support to succeed at it.",
    "{name} notices and recognizes good work.",
  ],
  "Delivering results": [
    "{name} sets clear expectations for the work.",
    "{name} removes obstacles that slow others down.",
    "{name} holds people to account in a fair way.",
    "{name} follows through on commitments to other teams.",
  ],
  "Leading change": [
    "{name} explains the reasons for a change before asking people to make it.",
    "{name} involves the people affected in shaping a change.",
    "{name} supports people through the hard parts of a change.",
    "{name} checks whether a change is working and adjusts it.",
  ],
};

export const leadership360: BundledTemplate = {
  key: "leadership-360",
  name: "Leadership 360",
  description:
    "360 feedback on one person: 24 statements across the six leadership competencies, rated by their manager, peers, direct reports and others, plus two open questions. Takes raters about eight minutes.",
  kind: "competency",
  license: "CC BY 4.0, Talentz contributors",
  content: {
    audience: "360",
    competencies: leadershipCompetencies.content.competencies.map((c) => ({
      name: c.name,
      description: c.description,
      targetLevel: c.targetLevel,
      items: statements[c.name].map((text) => ({ text })),
      suggestions: c.suggestions,
    })),
    commentQuestions: ["What should {name} keep doing?", "What is one thing {name} could do differently to be more effective?"],
  },
};
