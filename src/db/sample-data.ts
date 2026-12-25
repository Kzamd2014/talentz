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

// --- Release 4: 360s, a cohort, talent reviews and succession -------------------

/** More people for the talent sample, on the sample teams (Jordan and Priya are added with their plans). */
export const sampleTalentPeople = [
  { name: "Alex Morgan", email: "alex.morgan@example.com", jobTitle: "Operations manager", team: "Operations" },
  { name: "Casey Brooks", email: "casey.brooks@example.com", jobTitle: "Shift supervisor", team: "Operations" },
  { name: "Dana Whitfield", email: "dana.whitfield@example.com", jobTitle: "Logistics coordinator", team: "Operations" },
  { name: "Eli Navarro", email: "eli.navarro@example.com", jobTitle: "Quality lead", team: "Operations" },
  { name: "Fatima Rahman", email: "fatima.rahman@example.com", jobTitle: "Sales director", team: "Sales" },
  { name: "Grace Kim", email: "grace.kim@example.com", jobTitle: "Account manager", team: "Sales" },
  { name: "Hugo Martin", email: "hugo.martin@example.com", jobTitle: "Account manager", team: "Sales" },
  { name: "Kofi Mensah", email: "kofi.mensah@example.com", jobTitle: "Regional sales lead", team: "Sales" },
] as const;

/** Raters for each sample 360: 5 peers, 2 direct reports and the manager (8 in all). */
export const sample360Raters = ["peer", "peer", "peer", "peer", "peer", "direct_report", "direct_report", "manager"] as const;

/** Typical all-rater scores by competency, first round. The rerun adds a little to each. */
export const sample360Scores: Record<string, number> = {
  "Setting direction": 3.4,
  "Building trust": 4.1,
  "Communicating and listening": 3.0,
  "Developing people": 3.3,
  "Delivering results": 3.9,
  "Leading change": 3.1,
};
export const sample360Lift = 0.4;

/** The person's own ratings in their 360 (Jordan's): they rate their listening higher than raters do. */
export const sample360Self: Record<string, number> = {
  "Setting direction": 3,
  "Building trust": 4,
  "Communicating and listening": 4,
  "Developing people": 3,
  "Delivering results": 4,
  "Leading change": 3,
};

/** Comments for the two 360 questions, one per rater, in rater order. Original wording. */
export const sample360Comments = [
  [
    "Keep giving the team clear goals at the start of each week.",
    "Keep the calm way you handle a busy shift.",
    "Keep sharing updates from the planning meeting.",
    "Keep thanking people when they cover a gap.",
    "Keep being fair when work has to be shared out.",
    "Keep coaching new starters on the floor.",
    "Keep making time for one-to-ones.",
    "Keep following through on what you agree with other teams.",
  ],
  [
    "Listen to the whole idea before replying.",
    "Explain the reasons behind a change earlier.",
    "Ask the team for views before deciding on the rota.",
    "Give feedback sooner, not only at reviews.",
    "Say no to extra requests so the team can focus.",
    "Share more about where the team is heading.",
    "Check in after a change to see how it is going.",
    "Involve the people affected in planning changes.",
  ],
];

/** The leadership program cohort: everyone with a sample 360. */
export const sampleCohortName = "Leadership program 2026";
export const sampleCohortPeople = ["Jordan Lee", "Alex Morgan", "Casey Brooks", "Dana Whitfield", "Eli Navarro", "Fatima Rahman", "Kofi Mensah"] as const;

type Lvl = "low" | "medium" | "high";
/** Two talent review rounds. The first is closed; the second is open, with calibration moves. */
export const sampleReviews = {
  first: { name: "Mid-year talent review 2026", daysAgo: 180 },
  second: { name: "Year-end talent review 2026", daysAgo: 7 },
  /** Placements by person: [mid-year performance, potential], [year-end performance, potential]. */
  placements: {
    "Jordan Lee": [["medium", "medium"], ["medium", "high"]],
    "Priya Shah": [["medium", "low"], ["medium", "medium"]],
    "Alex Morgan": [["high", "medium"], ["high", "high"]],
    "Casey Brooks": [["medium", "medium"], ["high", "medium"]],
    "Dana Whitfield": [["low", "medium"], ["medium", "medium"]],
    "Eli Navarro": [["medium", "high"], ["medium", "high"]],
    "Fatima Rahman": [["high", "high"], ["high", "high"]],
    "Grace Kim": [["medium", "medium"], ["medium", "medium"]],
    "Hugo Martin": [["low", "low"], ["low", "medium"]],
    "Kofi Mensah": [["high", "medium"], ["high", "medium"]],
  } as Record<string, [[Lvl, Lvl], [Lvl, Lvl]]>,
  notes: {
    "Jordan Lee": "Took on the rota project and brought the team with them.",
    "Dana Whitfield": "Much steadier since the new planning tool went live.",
  } as Record<string, string>,
  /** Moves made in calibration (from the year-end placement above to this). */
  moves: [
    { person: "Casey Brooks", to: ["high", "high"] as [Lvl, Lvl], reason: "Ran the night shift alone for two months; ready to be stretched." },
    { person: "Grace Kim", to: ["high", "medium"] as [Lvl, Lvl], reason: "Sales figures for the year were the team's best once returns were counted." },
  ],
  /** A proposal from the sample manager, waiting to be used or not. */
  proposal: { person: "Eli Navarro", placement: ["high", "high"] as [Lvl, Lvl], note: "Led the audit prep with very little help." },
  /** Who the calibration log says made the moves. */
  movedBy: "talent.team@example.com",
};

/** Key roles with their holder and successors. */
export const sampleRoles = [
  {
    title: "Operations manager",
    team: "Operations",
    holder: "Alex Morgan",
    successors: [
      { person: "Casey Brooks", readiness: "ready_now", note: "Has covered for Alex twice." },
      { person: "Jordan Lee", readiness: "one_to_two_years", note: "Needs more experience with budgets." },
    ],
  },
  {
    title: "Sales director",
    team: "Sales",
    holder: "Fatima Rahman",
    // Casey is named for two roles, so the what-if page has an overlap to show.
    successors: [
      { person: "Kofi Mensah", readiness: "one_to_two_years", note: "" },
      { person: "Casey Brooks", readiness: "three_plus_years", note: "" },
    ],
  },
  { title: "Quality lead", team: "Operations", holder: "Eli Navarro", successors: [] },
] as const;

/** Two talent pools: one that meets its aim, and one that is thin. */
export const samplePools = [
  {
    name: "Future team leads",
    purpose: "Runs a shift or a small team day to day, and coaches the people in it.",
    readyAim: 1,
    people: [
      { person: "Casey Brooks", readiness: "ready_now", note: "Already runs the late shift when needed." },
      { person: "Priya Shah", readiness: "one_to_two_years", note: "Leading the rota project is good practice." },
      { person: "Dana Whitfield", readiness: "three_plus_years", note: "" },
    ],
  },
  {
    name: "Future department heads",
    purpose: "Owns a budget and leads through other managers.",
    readyAim: 2,
    people: [
      { person: "Jordan Lee", readiness: "one_to_two_years", note: "Next step is owning a budget." },
      { person: "Kofi Mensah", readiness: "one_to_two_years", note: "" },
      { person: "Casey Brooks", readiness: "three_plus_years", note: "" },
    ],
  },
] as const;

// --- Release 5 sample: a year of impact, access codes, fairness -------------------

/** A pulse run every quarter for a year, rising slowly. Days ago each round closed, and the lift on typicalScores. */
export const sampleQuarterlyPulse = {
  name: "Quarterly pulse (sample)",
  rounds: [
    { daysAgo: 330, lift: -0.3 },
    { daysAgo: 240, lift: -0.15 },
    { daysAgo: 150, lift: 0.05 },
    { daysAgo: 60, lift: 0.3 },
  ],
  /** Respondents per round: both teams pass the floor, so managers see their team over time. */
  groups: [...Array<string>(6).fill("Operations"), ...Array<string>(6).fill("Sales")],
};

/** A second change, with two closed readiness rounds and one adoption measure. */
export const sampleSecondChange = {
  change: {
    name: "Hybrid working (sample)",
    description: "Two office days a week, with desks booked through the app.",
    startDate: "2026-01-15",
    goLiveDate: "2026-04-01",
  },
  rounds: [
    { label: "Before", daysAgo: 300, lift: -0.4 },
    { label: "After", daysAgo: 120, lift: 0.35 },
  ],
  measure: { name: "Desks booked through the app", unit: "%", target: 70 },
  /** Monthly values, oldest first, ending last month. */
  values: [12, 25, 38, 47, 55, 59, 63, 66],
};

/** An optional fairness field and each sample person's value (5 and 5, so both groups can be compared). */
export const sampleFairnessField = {
  name: "Working pattern",
  choices: "Full time\nPart time",
  values: {
    "Alex Morgan": "Full time",
    "Casey Brooks": "Full time",
    "Eli Navarro": "Full time",
    "Fatima Rahman": "Full time",
    "Kofi Mensah": "Full time",
    "Jordan Lee": "Part time",
    "Priya Shah": "Part time",
    "Dana Whitfield": "Part time",
    "Grace Kim": "Part time",
    "Hugo Martin": "Part time",
  } as Record<string, string>,
};

/**
 * Last year's closed talent review: 5 of 10 people in high-potential boxes,
 * 4 of them full time, so the fairness check has a gap worth a look.
 */
export const sampleEarlierReview = {
  name: "Year-end talent review 2025",
  daysAgo: 350,
  placements: {
    "Alex Morgan": ["high", "high"],
    "Casey Brooks": ["medium", "high"],
    "Eli Navarro": ["medium", "high"],
    "Fatima Rahman": ["high", "high"],
    "Kofi Mensah": ["high", "medium"],
    "Jordan Lee": ["medium", "high"],
    "Priya Shah": ["medium", "low"],
    "Dana Whitfield": ["low", "medium"],
    "Grace Kim": ["medium", "medium"],
    "Hugo Martin": ["low", "low"],
  } as Record<string, ["low" | "medium" | "high", "low" | "medium" | "high"]>,
};

/** Printed access codes on the sample pulse: how many, and how many were used. */
export const sampleCodes = { made: 10, used: 4, group: "Operations" };
