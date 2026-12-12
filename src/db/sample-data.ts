/**
 * Sample responses for the demo and local development. The sample assessment
 * is made from the bundled engagement pulse template.
 */
export const sampleAssessmentName = "Team pulse (sample)";
export const sampleTemplateKey = "engagement-pulse";

/** Rough average score for each theme, so the sample results show some gaps. */
export const typicalScores: Record<string, number> = {
  Clarity: 3.4,
  Support: 3.9,
  Growth: 2.9,
  "Workload and belonging": 3.2,
};

/** Sample comments, one list per open question in the template, in order. */
export const sampleComments: string[][] = [
  [
    "Fewer meetings so I have time to focus.",
    "Clearer priorities each week.",
    "Better handover notes between shifts.",
    "More time to plan before projects start.",
    "Faster answers on approvals.",
    "Clearer priorities when things change.",
    "A shared place for team documents.",
  ],
  [
    "Helping each other out when things get busy.",
    "The weekly check-in, it keeps us on track.",
    "Celebrating small wins.",
    "Being honest with each other.",
    "Sharing what we learn.",
    "The friendly atmosphere.",
    "Asking for our views like this.",
  ],
];

/** Invite list: 9 people in two groups, 7 of whom have responded. */
export const sampleRespondents = [
  { email: "alex@example.com", group: "Operations", responded: true },
  { email: "blair@example.com", group: "Operations", responded: true },
  { email: "casey@example.com", group: "Operations", responded: true },
  { email: "devon@example.com", group: "Operations", responded: true },
  { email: "emery@example.com", group: "Operations", responded: true },
  { email: "frankie@example.com", group: "Sales", responded: true },
  { email: "gray@example.com", group: "Sales", responded: true },
  { email: "harper@example.com", group: "Sales", responded: false },
  { email: "indy@example.com", group: "Sales", responded: false },
];
