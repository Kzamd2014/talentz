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

/** A sample change with two readiness rounds, to show readiness moving. */
export const sampleChange = {
  name: "New scheduling system (sample)",
  description: "Shift scheduling moves from spreadsheets to one shared system.",
  startDate: "2026-09-01",
  goLiveDate: "2027-02-01",
};
export const sampleReadinessTemplateKey = "change-readiness";

/** The readiness rounds, oldest first, with rough theme averages for each. */
export const sampleReadinessRounds = [
  {
    name: "Scheduling readiness: baseline (sample)",
    label: "Baseline",
    status: "closed" as const,
    createdOn: "2026-09-15",
    scores: {
      "Understanding why": 2.8,
      "Belief in the change": 3.1,
      "Ability and support": 2.6,
      "Leadership backing": 3.4,
      Capacity: 2.4,
    } as Record<string, number>,
  },
  {
    name: "Scheduling readiness: mid-point (sample)",
    label: "Mid-point",
    status: "open" as const,
    createdOn: "2026-11-16",
    scores: {
      "Understanding why": 3.9,
      "Belief in the change": 3.5,
      "Ability and support": 3.2,
      "Leadership backing": 3.8,
      Capacity: 2.7,
    } as Record<string, number>,
  },
];

/** Readiness comments, one list per open question. */
export const sampleReadinessComments: string[][] = [
  [
    "Hands-on practice before go-live.",
    "A clear date for when the old spreadsheets stop.",
    "Someone on each shift who knows the new system.",
    "Short how-to guides we can keep at our desks.",
    "Time in the rota to learn it.",
  ],
  [
    "Learning it during the busy season.",
    "Losing the shift swaps we agreed informally.",
    "Not much, it sounds better than what we have.",
    "Whether it works on our phones.",
    "Too many changes at once this year.",
  ],
];

/** Readiness respondents per round, by group: both groups pass the floor, so the heatmap shows both. */
export const sampleReadinessGroups = [
  ...Array<string>(6).fill("Operations"),
  ...Array<string>(5).fill("Sales"),
];

/**
 * Stakeholders on the sample change, by role only. `was` is where they sat a
 * month ago, to show a move on the map.
 */
export const sampleStakeholders = [
  { name: "Head of Operations", group: "Operations", influence: 5, support: 4, was: { influence: 5, support: 3 }, action: "Ask them to open the launch briefing", actionOwner: "Change lead" },
  { name: "Sales director", group: "Sales", influence: 5, support: 2, action: "Meet one to one about shift cover at quarter-end", actionOwner: "Change lead" },
  { name: "Finance lead", group: "Finance", influence: 4, support: 3, action: "Share the cost comparison", actionOwner: "Project sponsor" },
  { name: "Shift supervisors", group: "Operations", influence: 3, support: 3, action: "Run a hands-on session before go-live", actionOwner: "Trainer" },
  { name: "IT service desk", group: "IT", influence: 2, support: 5, action: null, actionOwner: null },
];

/** Adoption measures on the sample change, with monthly values. */
export const sampleAdoption = [
  {
    name: "Teams using the new rota",
    unit: "%",
    target: 80,
    values: [
      { recordedOn: "2026-09-30", value: 5 },
      { recordedOn: "2026-10-30", value: 15 },
      { recordedOn: "2026-11-30", value: 32 },
      { recordedOn: "2026-12-11", value: 41 },
    ],
  },
  {
    name: "Shift swaps made in the system",
    unit: "a week",
    target: 50,
    values: [
      { recordedOn: "2026-09-30", value: 4 },
      { recordedOn: "2026-10-30", value: 12 },
      { recordedOn: "2026-11-30", value: 26 },
      { recordedOn: "2026-12-11", value: 31 },
    ],
  },
];

/**
 * A sample development plan with two check-ins, so the plan pages show
 * progress. Days are relative to the day the sample is loaded. Made up; never
 * drawn from the sample survey.
 */
export const samplePlan = {
  person: { name: "Jordan Lee", email: "jordan.lee@example.com", jobTitle: "Operations team lead" },
  title: "Growing as a team lead",
  startedDaysAgo: 90,
  reviewInDays: 90,
  goals: [
    {
      competency: "Developing people",
      currentLevel: 2,
      targetLevel: 4,
      selfLevel: 3,
      why: "The team has grown to eight, and each person needs a clear next step.",
      actions: [
        { text: "Hold a monthly one-to-one with each person, with one question about their development", kind: "on_the_job", dueInDays: -30, status: "done" },
        { text: "Plan two stretch assignments with an experienced team lead", kind: "with_others", dueInDays: 20, status: "in_progress" },
      ],
    },
    {
      competency: "Communicating and listening",
      currentLevel: 3,
      targetLevel: 4,
      selfLevel: 3,
      why: "Feedback from the team is that decisions arrive without the reasons.",
      actions: [
        { text: "Start each weekly team meeting with ten minutes for the team's questions", kind: "on_the_job", dueInDays: -45, status: "done" },
        { text: "Finish a short course on giving feedback", kind: "learning", dueInDays: -5, status: "not_started" },
      ],
    },
  ],
  checkIns: [
    { daysAgo: 60, levels: [2, 3], note: "Agreed a monthly one-to-one rhythm. Jordan wants practice at giving feedback that lands." },
    {
      daysAgo: 28,
      levels: [3, 3],
      note: "One-to-ones are in place and the team says they help. Next: the feedback course and the first stretch assignment.",
    },
  ],
} as const;

/** Teams for the sample organization, matched to the survey groups. */
export const sampleTeams = [
  { name: "Operations", groupTags: ["Operations"] },
  { name: "Sales", groupTags: ["Sales"] },
] as const;

/** The sample manager, who manages the Operations team. */
export const sampleManager = { name: "Sam Rivera", email: "sam.rivera@example.com", team: "Operations" } as const;

/** A second plan on the Operations team that is not shared with the manager. */
export const samplePrivatePlan = {
  person: { name: "Priya Shah", email: "priya.shah@example.com", jobTitle: "Planner" },
  title: "Leading the new rota project",
  startedDaysAgo: 40,
  reviewInDays: 140,
  goals: [
    {
      competency: "Leading change",
      currentLevel: 2,
      targetLevel: 3,
      selfLevel: 2,
      why: "Priya leads the move to the new rota and wants to bring the team along.",
      actions: [
        { text: "Run a short session with each shift on what changes and why", kind: "on_the_job", dueInDays: 14, status: "in_progress" },
      ],
    },
  ],
  checkIns: [{ daysAgo: 10, levels: [2], note: "Sessions planned for two of three shifts." }],
} as const;
