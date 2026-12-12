/**
 * Sample content for the demo and local development. Written for Talentz
 * (CC BY 4.0, like the bundled templates). Not a real survey instrument.
 */
export const sampleAssessment = {
  name: "Team pulse (sample)",
  themes: [
    {
      name: "Clarity",
      targetLevel: 4,
      typicalScore: 3.4,
      items: [
        "I know what is expected of me at work.",
        "I understand how my work connects to the team's goals.",
      ],
    },
    {
      name: "Support",
      targetLevel: 4,
      typicalScore: 3.9,
      items: [
        "I have the tools and information I need to do my job well.",
        "I can ask for help without worrying about how it looks.",
      ],
    },
    {
      name: "Growth",
      targetLevel: 3.5,
      typicalScore: 2.9,
      items: [
        "In the last six months, someone has talked with me about my progress.",
        "I have chances to learn and grow here.",
      ],
    },
    {
      name: "Recognition",
      targetLevel: 3.5,
      typicalScore: 3.2,
      items: ["When I do good work, it is noticed."],
    },
  ],
  commentPrompts: [
    {
      text: "What is one thing that would make your work easier?",
      sampleComments: [
        "Fewer meetings so I have time to focus.",
        "Clearer priorities each week.",
        "Better handover notes between shifts.",
        "More time to plan before projects start.",
        "Faster answers on approvals.",
        "Clearer priorities when things change.",
        "A shared place for team documents.",
      ],
    },
    {
      text: "Anything else you would like to share?",
      sampleComments: [
        "The team is supportive and easy to work with.",
        "I would like more regular check-ins about my development.",
        "Workload has been heavy this quarter.",
        "Good team, but we rarely celebrate wins.",
        "I want to understand where the company is heading.",
        "More training options would help.",
        "Thanks for asking.",
      ],
    },
  ],
};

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
