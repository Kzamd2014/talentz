/**
 * Example role profiles, written for Talentz (CC BY 4.0 like the templates;
 * no wording from published competency models). Added to an organization only
 * when a practitioner asks, and loaded in the demo. A starting point to edit,
 * not a standard.
 */
import type { ProfileInput } from "./profiles";

/** What each competency looks like at each level the examples use. */
const LOOKS_LIKE: Record<string, Partial<Record<1 | 2 | 3 | 4 | 5, string>>> = {
  "Planning the work": {
    2: "Plans their own week, and says early when something will be late.",
    3: "Plans work for a small group, with room for the unexpected.",
    4: "Balances several teams' plans, and helps leads fix a plan that is slipping.",
    5: "Sets what the whole department will and won't take on this year.",
  },
  "Solving problems": {
    2: "Fixes everyday problems, and brings the odd ones to someone with the facts gathered.",
    3: "Finds what is causing a problem and fixes that, not only what it led to.",
    4: "Helps others work through hard problems instead of taking them over.",
  },
  "Working with others": {
    2: "Keeps promises to teammates and asks for help in good time.",
    3: "Sorts out a disagreement with another team directly and fairly.",
    4: "Gets several teams to agree on one way forward.",
    5: "Builds lasting ties with partners outside the organization.",
  },
  "Explaining things clearly": {
    2: "Passes on what the next person needs to know, in plain words.",
    3: "Explains a decision and the reasons for it to a team, and takes questions.",
    4: "Gives difficult news in person, and checks how it was heard.",
    5: "Tells one clear story about where the organization is going.",
  },
  "Helping people grow": {
    1: "Shows new starters how things are done.",
    3: "Holds regular one-to-ones, and gives each person a next step to work on.",
    4: "Coaches other leads, and gives people work that stretches them.",
    5: "Makes time and money for learning, and expects every manager to do the same.",
  },
  "Looking after money": {
    1: "Knows what their work costs and avoids waste.",
    2: "Keeps a small budget on track and explains any overspend.",
    3: "Builds a yearly budget and moves money when priorities change.",
    4: "Weighs up large spending choices, and shows others how to make the case for one.",
  },
  "Making work better": {
    2: "Points out steps that waste time and suggests something simpler.",
    3: "Tries a change on a small scale, measures it, then keeps it or drops it.",
    4: "Runs improvements across teams and shares what was learned.",
  },
  "Checking quality": {
    2: "Checks their own work against the agreed standard before handing it on.",
    3: "Spots a pattern in mistakes and traces where it starts.",
    4: "Writes the standard with the people who use it, and trains others to check against it.",
  },
  "Knowing the customer": {
    3: "Knows what each customer is trying to do, and spots when that changes.",
    4: "Joins hard customer conversations to support the team, then talks through what worked.",
    5: "Decides which customers to serve and what to promise them.",
  },
  "Agreeing a deal": {
    3: "Agrees terms that work for both sides without giving away more than needed.",
    4: "Prepares the team for large deals, and steps in only when asked.",
    5: "Sets the limits everyone else works within on price and terms.",
  },
};

type Example = Omit<ProfileInput, "competencies"> & { levels: Record<string, 1 | 2 | 3 | 4 | 5>; next: string[] };

const EXAMPLES: Example[] = [
  {
    title: "Logistics coordinator",
    family: "Operations",
    summary: "Keeps deliveries and stock moving day to day.",
    levels: { "Planning the work": 2, "Solving problems": 2, "Working with others": 2, "Explaining things clearly": 2, "Checking quality": 2, "Helping people grow": 1 },
    next: ["Operations team lead", "Quality lead"],
  },
  {
    title: "Operations team lead",
    family: "Operations",
    summary: "Runs a shift or a small team, and helps the people in it do good work.",
    levels: { "Planning the work": 3, "Solving problems": 3, "Working with others": 3, "Explaining things clearly": 3, "Helping people grow": 3, "Making work better": 2, "Looking after money": 1 },
    next: ["Operations manager", "Quality lead"],
  },
  {
    title: "Quality lead",
    family: "Operations",
    summary: "Finds where mistakes start and helps teams stop them happening again.",
    levels: { "Checking quality": 4, "Making work better": 4, "Solving problems": 4, "Working with others": 3, "Explaining things clearly": 3, "Looking after money": 1 },
    next: ["Operations manager"],
  },
  {
    title: "Operations manager",
    family: "Operations",
    summary: "Leads several teams through their leads, and owns the budget and the plan for the year.",
    levels: { "Planning the work": 4, "Solving problems": 4, "Working with others": 4, "Explaining things clearly": 4, "Helping people grow": 4, "Making work better": 4, "Looking after money": 3 },
    next: [],
  },
  {
    title: "Account manager",
    family: "Sales",
    summary: "Looks after a set of customers and grows the work done with them.",
    levels: { "Knowing the customer": 3, "Agreeing a deal": 3, "Planning the work": 2, "Working with others": 2, "Explaining things clearly": 3 },
    next: ["Regional sales lead"],
  },
  {
    title: "Regional sales lead",
    family: "Sales",
    summary: "Leads the account managers in one region and backs them on the hardest deals.",
    levels: { "Knowing the customer": 4, "Agreeing a deal": 4, "Planning the work": 3, "Working with others": 3, "Explaining things clearly": 3, "Helping people grow": 3, "Looking after money": 2 },
    next: ["Sales director", "Operations manager"],
  },
  {
    title: "Sales director",
    family: "Sales",
    summary: "Decides where the organization sells and what it promises, and leads the regional leads.",
    levels: { "Knowing the customer": 5, "Agreeing a deal": 5, "Planning the work": 5, "Working with others": 5, "Explaining things clearly": 5, "Helping people grow": 5, "Looking after money": 4 },
    next: [],
  },
];

export const EXAMPLE_PROFILES: (ProfileInput & { next: string[] })[] = EXAMPLES.map(({ levels, ...rest }) => ({
  ...rest,
  competencies: Object.entries(levels).map(([name, level]) => ({ name, level, looksLike: LOOKS_LIKE[name]?.[level] ?? "" })),
}));
